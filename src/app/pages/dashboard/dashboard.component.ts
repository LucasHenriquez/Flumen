import { ChangeDetectorRef, Component, DestroyRef, HostListener, OnInit, Inject, PLATFORM_ID, effect, inject, untracked } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { filter, map, Subscription } from 'rxjs';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService, PerfilUsuario } from '../../services/auth.service';
import { CalculoService } from '../../services/calculo.service';
import { CultivoConfig, CanaletaSecundaria, UbicacionCanal, OrientacionRed, TurnoHistorial, MATERIALES_CANAL } from './models/dashboard.models';
import { CATALOGO_CULTIVOS_CHILE } from './data/cultivos.data';

import { CadCanvasComponent } from './components/cad-canvas/cad-canvas.component';
import { InspectorPanelComponent } from './components/inspector-panel/inspector-panel.component';
import { TurnosHistoryComponent } from './components/turnos-history/turnos-history.component';
import { FormsModule } from '@angular/forms';
import { InfoTooltipComponent } from '../../components/info-tooltip/info-tooltip.component';
import { ClimaService } from '../../services/clima.service';
import type * as ExcelJS from 'exceljs';
import { horaAMinutos, minutosAHora, calcularPicoCaudal } from './data/agenda';
import { DashboardModalDirective } from './components/dashboard-modal.directive';
import { DashboardIconComponent } from './components/dashboard-icon.component';

interface EscenarioRiego {
  predio: string;
  cultivo: string;
  superficieHa: number;
  tiranteCm: number;
  tarifa: number;
  ajusteClimatico: boolean;
  caudal: number;
  volumen: number;
  duracion: number | null;
  costo: number;
}

type SeccionDetalle = 'duracion' | 'caudal' | 'volumen' | 'costo' | 'diagnostico' | 'ahorro' | 'orden' | 'historial';

const TITULOS_DETALLE: Record<SeccionDetalle, string> = {
  duracion: 'Duración estimada',
  caudal: 'Caudal efectivo',
  volumen: 'Volumen objetivo',
  costo: 'Costo estimado',
  diagnostico: 'Diagnóstico hidráulico',
  ahorro: 'Estimación de ahorro',
  orden: 'Vista previa de la orden de riego',
  historial: 'Detalle del turno guardado'
};

@Component({
  selector: 'app-dashboard',
  standalone: true,
  providers: [ClimaService],
  imports: [
    CommonModule,
    RouterOutlet, RouterLink, RouterLinkActive,
    CadCanvasComponent,
    InspectorPanelComponent,
    FormsModule,
    TurnosHistoryComponent,
    InfoTooltipComponent,
    DashboardModalDirective,
    DashboardIconComponent
  ],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss', './dashboard-shell.scss', './dashboard-campo.scss']
})
export class DashboardComponent implements OnInit {
  private readonly cdr = inject(ChangeDetectorRef);
  escenarios: Partial<Record<'A' | 'B', EscenarioRiego>> = {};
  errorEscenarios = '';
  readonly metricasEscenario = [
    { clave: 'caudal', etiqueta: 'Caudal efectivo', unidad: 'L/s' },
    { clave: 'volumen', etiqueta: 'Volumen objetivo', unidad: 'm³' },
    { clave: 'duracion', etiqueta: 'Duración', unidad: 'min' },
    { clave: 'costo', etiqueta: 'Costo estimado', unidad: 'CLP' }
  ] as const;
  readonly titulosDetalle = TITULOS_DETALLE;
  detalleActivo: SeccionDetalle | null = null;
  turnoSeleccionado?: {
    predio: string;
    fecha?: string;
    cultivo: string;
    caudal?: number;
    volumen?: number;
    costo?: number;
    duracion: string;
  };
  sidebarColapsada: boolean = false;
  sidebarMovilAbierta: boolean = false;
// Modo de interfaz: 'campo' (guiado 3 pasos) vs 'tecnico' (completo con CAD)
  modoInterfaz: 'campo' | 'tecnico' = 'tecnico';
  unidadSuperficieCampo: 'ha' | 'cuadras' = 'ha';
  valorSuperficieCampo: number | null = 2.0;
  pasoCampo: 1 | 2 | 3 = 1;
  readonly materialesCanal = MATERIALES_CANAL;
  readonly cultivosCampo = ['palto', 'cerezo', 'uva_mesa', 'tomate', 'choclo', 'lechuga'];
  canalCampo: { ancho: number | null; tirante: number | null; pendiente: number | null; rugosidad: number | null } = {
    ancho: null, tirante: null, pendiente: null, rugosidad: null
  };
  errorCampo = '';

  // Reporte rápido de emergencias / fallas en canal (Manual CNR)
  mostrarModalIncidencia: boolean = false;
  incidenciaCanal = {
    tipo: 'compuerta_trancada',
    descripcion: ''
  };
  incidenciasReportadas: Array<{
    id: number;
    fecha: string;
    predio: string;
    tipoEtiqueta: string;
    descripcion: string;
  }> = [];
  usuario: PerfilUsuario = {
    nombre: 'Regante',
    correo: '',
    ocupacion: 'agricultor_particular'
  };
  ocupacionEtiqueta: string = 'Agricultor / Regante Particular';

  // Parcela y Cuarteles
  nombrePredio: string = 'Sector Los Maitenes - Cuartel 1';
  parcelaAnchoM: number = 100;
  parcelaLargoM: number = 200;
  superficieHa: number = 2.0;
  numCuarteles: number = 2;

  private readonly router = inject(Router);
  readonly mostrarResumen = toSignal(
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      map(() => this.router.isActive('/dashboard', {
        paths: 'exact', queryParams: 'ignored', fragment: 'ignored', matrixParams: 'ignored'
      }))
    ),
    { initialValue: true }
  );

  // Punto 3: Métricas de ahorro (Riego Tradicional 48% vs Flumen 85%)
  ahorroTurnoM3: number = 0;
  ahorroTurnoCLP: number = 0;
  volumenTradicionalM3: number = 0;

  // Punto 4: Agenda de Reparto y Detección de Conflictos de Canal
  mostrarModalAgenda: boolean = false;
  capacidadMaximaCanalLps: number = 350;
  errorAgenda = '';
  nuevoBloqueAgenda = {
    predio: '',
    horaInicio: '08:00',
    caudalSolicitadoLps: 150,
    duracionHoras: 2
  };
  agendaTurnos: Array<{
    id: number;
    predio: string;
    horaInicio: string;
    horaFin: string;
    caudalLps: number;
    duracionHoras: number;
  }> = [
    { id: 1, predio: 'Parcela El Almendro - Rol 104-2', horaInicio: '06:00', horaFin: '09:30', caudalLps: 180, duracionHoras: 3.5 },
    { id: 2, predio: 'Agrícola Santa Rosa - Sector B', horaInicio: '08:00', horaFin: '11:00', caudalLps: 140, duracionHoras: 3.0 }
  ];

  // Cultivo y Topografía
  cultivos = CATALOGO_CULTIVOS_CHILE;
  cultivoKey: string = 'palto';

  // Hidráulica
  ubicacionCanal: UbicacionCanal = 'norte';
  orientacionRegaderas: OrientacionRed = 'vertical';
  anchoBase: number = 0.80;
  tiranteCm: number = 40;
  pendientePorc: number = 0.15;
  tarifaM3CLP: number = 22;
  rugosidadManning: number = 0.015;

  // Estado del Canvas CAD
  posicionCanalMatriz = 0;
  canaletas: CanaletaSecundaria[] = [];

  // Resultados calculados
  volumenObjetivoM3: number = 0;
  caudalLps: number = 0;
  caudalM3s: number = 0;
  velocidadAgua: number = 0;
  radioHidraulico: number = 0;
  froude: number = 0;
  regimen: string = 'Subcrítico';
  tiempoTotalHoras: number = 0;
  horasTurno: number = 0;
  minutosTurno: number = 0;
  costoTotalCLP: number = 0;

  historial: any[] = [];
  cargandoHistorial = false;
  errorHistorial = '';
  private consultaHistorial?: Subscription;
  guardando: boolean = false;
  mensajeAlerta: string = '';

  // Modal de configuración
  mostrarModalConfig: boolean = false;
  errorConfig = '';
  usuarioEdit = {
    nombre: '',
    correo: '',
    ocupacion: 'agricultor_particular',
    asociacion: '',
    tarifaM3CLP: 22 as number | null
  };

  constructor(
    private authService: AuthService,
    private calculoService: CalculoService,
    readonly climaService: ClimaService,
    private destroyRef: DestroyRef,
    @Inject(PLATFORM_ID) private platformId: Object
  ) {
    effect(() => {
      this.climaService.ajusteActivo();
      this.climaService.datos();
      untracked(() => this.recalcular());
    });
  }

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      const perfil = this.authService.obtenerPerfilLocal();
      if (perfil) {
        this.usuario = perfil;
        this.asignarEtiquetaOcupacion(perfil.ocupacion);
      }
      this.climaService.cargar();
      this.cargarHistorial();
    }

    this.generarCanaletasPorDefecto();
    this.recalcular();
  }

  capturarEscenario(letra: 'A' | 'B'): void {
    const { caudalLps, volumenObjetivoM3, tiempoTotalHoras, costoTotalCLP } = this;
    if ([caudalLps, volumenObjetivoM3, tiempoTotalHoras, costoTotalCLP].some(
      valor => !Number.isFinite(valor) || valor < 0
    ) || !Number.isFinite(this.superficieHa) || this.superficieHa <= 0) {
      this.errorEscenarios = 'Revisa la superficie y los parámetros antes de guardar el escenario.';
      return;
    }

    this.escenarios[letra] = {
      predio: this.nombrePredio || 'Sin nombre',
      cultivo: this.cultivoActual.nombre,
      superficieHa: this.superficieHa,
      tiranteCm: this.tiranteCm,
      tarifa: this.tarifaM3CLP,
      ajusteClimatico: this.climaService.ajusteActivo(),
      caudal: caudalLps,
      volumen: volumenObjetivoM3,
      duracion: tiempoTotalHoras === 0 && volumenObjetivoM3 > 0 ? null : Math.round(tiempoTotalHoras * 60),
      costo: costoTotalCLP
    };
    this.errorEscenarios = '';
  }

  limpiarEscenarios(): void {
    this.escenarios = {};
    this.errorEscenarios = '';
  }

  get cultivoActual(): CultivoConfig {
    return this.cultivos[this.cultivoKey] ||
           this.cultivos['palto'] ||
           Object.values(this.cultivos)[0];
  }

  get tiempoPorCuartelStr(): string {
    if (this.numCuarteles <= 1 || this.tiempoTotalHoras <= 0) {
      return `${this.horasTurno}h ${this.minutosTurno}m total`;
    }
    const minutos = Math.round(this.tiempoTotalHoras * 60 / this.numCuarteles);
    return `${Math.floor(minutos / 60)}h ${String(minutos % 60).padStart(2, '0')}m / sector`;
  }

  get diagnosticoHidraulico(): {
    nivel: 'ok' | 'warning' | 'danger';
    titulo: string;
    mensaje: string;
    accionRecomendada: string;
  } {
    const abiertas = this.canaletas.filter(c => c.abierta !== false).length;

    if (this.canaletas.length > 0 && abiertas === 0) {
      return {
        nivel: 'danger',
        titulo: 'Paso de Agua Totalmente Cerrado',
        mensaje: 'Todas las compuertas están cerradas (0 L/s ingresando al terreno).',
        accionRecomendada: 'Haz clic en al menos un círculo rojo en el mapa para abrir el paso del agua.'
      };
    }

    if (this.rugosidadManning >= 0.025 && this.velocidadAgua > 1.2) {
      return {
        nivel: 'danger',
        titulo: `Alerta de Erosión en Canal de Tierra (${this.velocidadAgua} m/s)`,
        mensaje: 'El agua baja con demasiada fuerza para un canal sin cemento y puede socavar los bordes o arrastrar barro.',
        accionRecomendada: 'Reduce la inclinación o regula la entrada en la compuerta matriz.'
      };
    }

    if (this.regimen === 'Supercrítico') {
      return {
        nivel: 'warning',
        titulo: `Flujo Rápido / Turbulento (Froude: ${this.froude})`,
        mensaje: 'El agua corre en régimen acelerado; puede generar oleaje o desbordes al chocar con las compuertas.',
        accionRecomendada: 'Vigila el nivel del borde libre en las canaletas secundarias.'
      };
    }

    if (this.pendientePorc < 0.05 || this.velocidadAgua < 0.3) {
      return {
        nivel: 'warning',
        titulo: `Bajada Muy Suave (${this.velocidadAgua} m/s)`,
        mensaje: 'El agua avanza lento. Existe riesgo de acumulación de hojas, tierra o embancamiento en el fondo.',
        accionRecomendada: 'Mantén limpia la acequia de malezas antes de iniciar el turno.'
      };
    }

    return {
      nivel: 'ok',
      titulo: `Flujo estimado (${this.velocidadAgua} m/s)`,
      mensaje: `Régimen ${this.regimen.toLowerCase()} según los parámetros ingresados.`,
      accionRecomendada: `Mantén abiertas ${abiertas} de ${this.canaletas.length} canaletas durante ${this.horasTurno}h ${this.minutosTurno}m.`
    };
  }

  asignarEtiquetaOcupacion(ocupacion: string): void {
    const map: Record<string, string> = {
      agricultor_particular: 'Agricultor / Regante Particular',
      profesional_agronomo: 'Técnico Agrícola / Ingeniero Agrónomo',
      asociacion_canalistas: 'Administrador / Asociación de Canalistas',
      celador_compuerta: 'Regador / Celador de Compuerta'
    };
    this.ocupacionEtiqueta = map[ocupacion] || 'Regante Registrado';
  }

  onCambioParametros(data: any): void {
    const cambioUbicacion = this.ubicacionCanal !== data.ubicacionCanal;

    this.nombrePredio = data.nombrePredio;
    this.cultivoKey = data.cultivoKey;
    this.ubicacionCanal = data.ubicacionCanal;
    this.anchoBase = data.anchoBase;
    this.tiranteCm = data.tiranteCm;
    this.pendientePorc = data.pendientePorc;
    this.tarifaM3CLP = data.tarifaM3CLP;
    this.rugosidadManning = data.rugosidadManning;
    this.numCuarteles = data.numCuarteles;

    if (cambioUbicacion) {
      this.posicionCanalMatriz = this.ubicacionCanal === 'norte' || this.ubicacionCanal === 'oeste' ? 0 : 1;
    }

    this.onDimensionesChange({ ancho: data.anchoM, largo: data.largoM });
  }

  onDimensionesChange(event: { ancho: number; largo: number }): void {
    if (Number.isFinite(event.ancho) && event.ancho >= 1 && event.ancho <= 1500) {
      this.parcelaAnchoM = event.ancho;
    }
    if (Number.isFinite(event.largo) && event.largo >= 1 && event.largo <= 2500) {
      this.parcelaLargoM = event.largo;
    }
    this.superficieHa = this.parcelaAnchoM * this.parcelaLargoM / 10000;
    this.recalcular();
  }

  onCanaletasChange(nuevasCanaletas: CanaletaSecundaria[]): void {
    this.canaletas = nuevasCanaletas;
    this.recalcular();
  }

  recalcular(): void {
    const cultivo = this.cultivoActual;
    if (!cultivo) return;

    // Volumen base agronómico (eficiencia tecnificada/aforada ~85%)
    const volumenBaseM3 = this.superficieHa * cultivo.laminaMm * 10;

    // Punto 2: Aplicar factor climático si el usuario activó la recomendación
    const factorClima = this.climaService.ajusteActivo() ? this.climaService.factorAjuste ?? 1 : 1;

    this.volumenObjetivoM3 = Math.round(volumenBaseM3 * factorClima * 1000) / 1000;

    // Punto 3: Comparativa vs Riego Tradicional sin aforo ("al ojo", eficiencia ~48%)
    this.volumenTradicionalM3 = Math.round(volumenBaseM3 * (0.85 / 0.48));
    this.ahorroTurnoM3 = Math.max(0, this.volumenTradicionalM3 - this.volumenObjetivoM3);
    this.ahorroTurnoCLP = Math.round(this.ahorroTurnoM3 * this.tarifaM3CLP);

    const b = Number(this.anchoBase);
    const y = Number(this.tiranteCm) / 100;
    const S = Number(this.pendientePorc) / 100;
    const n = Number(this.rugosidadManning);
    const g = 9.81;

    const area = b * y;
    const perimetro = b + 2 * y;
    const radioH = perimetro > 0 ? area / perimetro : 0;
    const velocidad = b > 0 && y > 0 && n > 0 && S > 0
      ? (1 / n) * Math.pow(radioH, 2 / 3) * Math.sqrt(S)
      : 0;
    const caudalMatriz = area * velocidad;

    const totalCanaletas = this.canaletas.length;
    const abiertas = this.canaletas.filter(c => c.abierta !== false).length;
    const factorCaudal = totalCanaletas > 0 ? (abiertas / totalCanaletas) : 1;

    const caudalEfectivo = caudalMatriz * factorCaudal;

    this.radioHidraulico = parseFloat(radioH.toFixed(3));
    this.velocidadAgua = parseFloat(velocidad.toFixed(2));
    this.caudalM3s = parseFloat(caudalEfectivo.toFixed(3));
    this.caudalLps = Math.round(caudalEfectivo * 1000);

    const froude = y > 0 ? velocidad / Math.sqrt(g * y) : 0;
    this.froude = Number(froude.toFixed(2));
    this.regimen = this.froude === 1 ? 'Crítico' : froude > 1 ? 'Supercrítico' : 'Subcrítico';

    if (caudalEfectivo > 0 && this.volumenObjetivoM3 > 0) {
      this.tiempoTotalHoras = (this.volumenObjetivoM3 / caudalEfectivo) / 3600;
      this.horasTurno = Math.floor(this.tiempoTotalHoras);
      this.minutosTurno = Math.round((this.tiempoTotalHoras - this.horasTurno) * 60);
      if (this.minutosTurno === 60) {
        this.horasTurno += 1;
        this.minutosTurno = 0;
      }
    } else {
      this.tiempoTotalHoras = 0;
      this.horasTurno = 0;
      this.minutosTurno = 0;
    }

    this.costoTotalCLP = Math.round(this.volumenObjetivoM3 * this.tarifaM3CLP);
  }

  private siguienteCanaletaId = 1;

  generarCanaletasPorDefecto(): void {
    this.canaletas = [];
    for (let i = 1; i <= 3; i++) {
      this.canaletas.push({
        id: this.siguienteCanaletaId++,
        nombre: `Regadera ${i}`,
        posicion: i / 4,
        abierta: true
      });
    }
  }

  onAgregarCanaleta(): void {
    if (this.canaletas.length >= 8) return;
    const limites = [0, ...this.canaletas.map(canaleta => canaleta.posicion).sort((a, b) => a - b), 1];
    let mayorEspacio = 0;
    let posicion = 0.5;
    for (let i = 1; i < limites.length; i++) {
      const espacio = limites[i] - limites[i - 1];
      if (espacio > mayorEspacio) {
        mayorEspacio = espacio;
        posicion = limites[i - 1] + espacio / 2;
      }
    }
    this.canaletas = [...this.canaletas, {
      id: this.siguienteCanaletaId++,
      nombre: `Regadera ${this.canaletas.length + 1}`,
      posicion,
      abierta: true
    }];
    this.recalcular();
  }

  onEliminarCanaletaChild(index: number): void {
    this.canaletas = this.canaletas.filter((_canaleta, i) => i !== index);
    this.recalcular();
  }

  onConmutarOrientacion(): void {
    this.orientacionRegaderas = this.orientacionRegaderas === 'vertical' ? 'horizontal' : 'vertical';
    this.recalcular();
  }

  imprimirComprobanteTurno(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const w = window.open('', '_blank', 'width=800,height=900');
    if (!w) return;

    w.opener = null;
    w.document.write(`
      <!doctype html>
      <html>
      <head>
        <title>Comprobante de Turno - Flumen</title>
        <style>
          body { font-family: sans-serif; padding: 30px; color: #0f172a; }
          .header { border-bottom: 2px solid #1b4332; padding-bottom: 12px; margin-bottom: 20px; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 30px; }
          .card { border: 1px solid #cbd5e1; padding: 12px; border-radius: 6px; background: #f8fafc; }
          .card span { font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: bold; display: block; }
          .card strong { font-size: 15px; }
          .signs { margin-top: 50px; display: grid; grid-template-columns: 1fr 1fr; gap: 40px; text-align: center; }
          .line { border-top: 1px solid #000; padding-top: 5px; font-weight: bold; }
        </style>
      </head>
      <body>
        <div class="header">
          <h2>ORDEN DE MARCO PARTIDOR N° ${Math.floor(1000 + Math.random() * 9000)}</h2>
          <small>Asociación de Canalistas / Junta de Vigilancia - Sistema FLUMEN Chile</small>
        </div>
        <div class="grid">
          <div class="card"><span>Predio / Rol:</span><strong id="predio"></strong></div>
          <div class="card"><span>Regante Responsable:</span><strong id="regante"></strong></div>
          <div class="card"><span>Cultivo Afecto:</span><strong>${this.cultivoActual.nombre}</strong></div>
          <div class="card"><span>Superficie:</span><strong>${this.superficieHa} Ha (${this.numCuarteles} cuarteles)</strong></div>
          <div class="card"><span>Caudal Asignado:</span><strong>${this.caudalLps} L/s (${this.caudalM3s} m³/s)</strong></div>
          <div class="card"><span>Tirante en Acequia:</span><strong>${this.tiranteCm} cm (Solera: ${this.anchoBase} m)</strong></div>
          <div class="card"><span>Duración Total Turno:</span><strong>${this.horasTurno}h ${this.minutosTurno}m</strong></div>
          <div class="card"><span>Volumen Cubicado:</span><strong>${this.volumenObjetivoM3.toLocaleString()} m³</strong></div>
        </div>
        <div class="signs">
          <div><div class="line">Firma Celador / Juez de Río</div></div>
          <div><div class="line">Firma Regante Conforme</div></div>
        </div>
      </body>
      </html>
    `);
    w.document.getElementById('predio')!.textContent = this.nombrePredio;
    w.document.getElementById('regante')!.textContent = this.usuario.nombre;
    w.document.close();
    w.print();
  }

  guardarTurnoActual(): void {
    if (this.guardando) return;
    const positivos = [this.anchoBase, this.tiranteCm, this.rugosidadManning, this.superficieHa];
    const noNegativos = [this.pendientePorc, this.tarifaM3CLP];
    if (positivos.some(valor => !Number.isFinite(valor) || valor <= 0) ||
        noNegativos.some(valor => !Number.isFinite(valor) || valor < 0) ||
        (this.volumenObjetivoM3 > 0 && this.tiempoTotalHoras <= 0)) {
      this.mensajeAlerta = 'Revisa la superficie, los parámetros del canal y el paso de agua.';
      return;
    }
    this.guardando = true;
    this.mensajeAlerta = '';

    const b = Number(this.anchoBase);
    const y = Number(this.tiranteCm) / 100;
    const area = Number((b * y).toFixed(3));
    const perimetro = Number((b + 2 * y).toFixed(3));

    const usuarioId = this.usuario.id ?? this.usuario._id;
    const payload = {
      usuarioId: usuarioId && /^[0-9a-f]{24}$/i.test(usuarioId) ? usuarioId : null,
      nombrePredio: this.nombrePredio || 'Predio Agrícola General',
      cultivoKey: this.cultivoKey,
      cultivo: this.cultivoActual.nombre,
      cultivoIcono: this.cultivoActual.icono,
      parametrosCanal: {
        base: b,
        tirante: Number(this.tiranteCm),
        pendientePorc: Number(this.pendientePorc),
        rugosidad: Number(this.rugosidadManning),
        distanciaMetros: Number(this.parcelaLargoM) || 500
      },
      calculosHidraulicos: {
        areaM2: area,
        perimetroM: perimetro,
        radioHidraulicoM: Number(this.radioHidraulico),
        velocidadMs: Number(this.velocidadAgua),
        caudalM3s: Number(this.caudalM3s),
        caudalLitrosSeg: Number(this.caudalLps),
        froude: Number(this.froude),
        regimen: this.regimen || 'Subcrítico'
      },
      liquidacionTurno: {
        volumenM3: Number(this.volumenObjetivoM3),
        tiempoTotalHoras: Number(parseFloat(this.tiempoTotalHoras.toFixed(2))),
        tiempoHoras: Number(this.horasTurno),
        tiempoMinutos: Number(this.minutosTurno),
        tarifaM3: Number(this.tarifaM3CLP),
        costoTotalCLP: Number(this.costoTotalCLP),
        tiempoLlegadaMinutos: 0
      }
    };

    this.calculoService.guardarCalculo(payload).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.guardando = false;
        this.mensajeAlerta = '✓ Turno guardado en el historial.';
        this.cargarHistorial();
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.guardando = false;
        this.mensajeAlerta = this.mensajeErrorApi(err, 'No se pudo guardar el turno.');
        this.cdr.markForCheck();
      }
    });
  }

  cargarHistorial(): void {
    this.consultaHistorial?.unsubscribe();
    this.cargandoHistorial = true;
    this.errorHistorial = '';
    this.consultaHistorial = this.calculoService.obtenerHistorial()
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (res) => {
        this.historial = res.data || [];
        this.cargandoHistorial = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.cargandoHistorial = false;
        this.errorHistorial = this.mensajeErrorApi(err, 'No se pudo cargar el historial.');
        this.cdr.markForCheck();
      }
    });
  }

  eliminarRegistro(id: string): void {
    if (isPlatformBrowser(this.platformId) && confirm('¿Deseas eliminar este turno registrado?')) {
      this.calculoService.eliminarCalculo(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.historial = this.historial.filter(h => h._id !== id);
          this.cargarHistorial();
        },
        error: (err) => { this.mensajeAlerta = this.mensajeErrorApi(err, 'No se pudo eliminar el turno.'); }
      });
    }
  }

  private mensajeErrorApi(error: HttpErrorResponse, mensaje: string): string {
    return typeof error.error?.message === 'string' ? error.error.message : mensaje;
  }

  private generarGraficoTortaBase64(datosPorCultivo: { [key: string]: number }): string {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#1B4332';
    ctx.font = 'bold 18px Arial';
    ctx.fillText('DISTRIBUCIÓN DE VOLUMEN ENTREGADO POR CULTIVO', 30, 35);

    const labels = Object.keys(datosPorCultivo);
    const values = Object.values(datosPorCultivo);
    const total = values.reduce((a, b) => a + b, 0);

    if (total === 0) return '';

    const colors = ['#2D6A4F', '#52B788', '#74C69D', '#95D5B2', '#B7E4C7', '#D8F3DC'];
    let startAngle = 0;
    const centerX = 170;
    const centerY = 200;
    const radius = 110;

    values.forEach((val, i) => {
      const sliceAngle = (val / total) * 2 * Math.PI;
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.arc(centerX, centerY, radius, startAngle, startAngle + sliceAngle);
      ctx.closePath();

      ctx.fillStyle = colors[i % colors.length];
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();

      startAngle += sliceAngle;
    });

    let legendY = 120;
    labels.forEach((label, i) => {
      const val = values[i];
      const pct = ((val / total) * 100).toFixed(1);

      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(330, legendY - 12, 16, 16);

      ctx.fillStyle = '#1E293B';
      ctx.font = 'bold 13px Arial';
      ctx.fillText(`${label}`, 356, legendY);

      ctx.fillStyle = '#64748B';
      ctx.font = '12px Arial';
      ctx.fillText(`${val.toLocaleString('es-CL')} m³ (${pct}%)`, 356, legendY + 16);

      legendY += 45;
    });

    return canvas.toDataURL('image/png').split(',')[1];
  }

  // EXPORTACIÓN EXCEL (.XLSX) PROFESIONAL DIRECTA
  async exportarAExcel(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    if (this.historial.length === 0) {
      this.mensajeAlerta = 'No hay turnos registrados para exportar.';
      return;
    }

    this.mensajeAlerta = '';
    try {
      await this.descargarReporteExcel();
    } catch {
      this.mensajeAlerta = 'No se pudo generar el reporte de Excel.';
    }
  }

  private async descargarReporteExcel(): Promise<void> {
    const { Workbook } = await import('exceljs');
    const workbook = new Workbook();
    workbook.creator = 'FLUMEN - Gestión Hídrica';

    const volumenesPorCultivo: Record<string, number> = Object.create(null);
    this.historial.forEach(h => {
      const cultivo = h.cultivo || h.predio?.cultivo || 'Sin cultivo registrado';
      const vol = h.liquidacionTurno?.volumenM3 ?? h.gestionTurno?.volumenObjetivoM3 ?? 0;
      volumenesPorCultivo[cultivo] = (volumenesPorCultivo[cultivo] || 0) + vol;
    });

    // PESTAÑA 1: DASHBOARD CON GRÁFICO DE TORTA
    const wsResumen = workbook.addWorksheet('Dashboard Ejecutivo');
    wsResumen.views = [{ showGridLines: true }];

    wsResumen.columns = [
      { width: 22 }, { width: 22 }, { width: 22 },
      { width: 22 }, { width: 22 }, { width: 22 }, { width: 22 }
    ];

    wsResumen.mergeCells('A1:G2');
    const titleCell = wsResumen.getCell('A1');
    titleCell.value = 'FLUMEN - DASHBOARD EJECUTIVO DE GESTIÓN HÍDRICA';
    titleCell.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FFFFFF' } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '1B4332' } };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };

    wsResumen.getCell('A3').value = 'Reporte Consolidado | Asociación de Canalistas y Regantes';
    wsResumen.getCell('A3').font = { name: 'Calibri', size: 10, italic: true, color: { argb: '475569' } };

    const totalTurnos = this.historial.length;
    const volTotal = this.historial.reduce((acc, h) => acc + (h.liquidacionTurno?.volumenM3 || h.gestionTurno?.volumenObjetivoM3 || 0), 0);
    const costoTotal = this.historial.reduce((acc, h) => acc + (h.liquidacionTurno?.costoTotalCLP || h.gestionTurno?.costoTotalCLP || 0), 0);

    const cardFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'E8F5E9' } };
    const cardBorder: Partial<ExcelJS.Borders> = {
      top: { style: 'thin', color: { argb: 'A5D6A7' } },
      left: { style: 'thin', color: { argb: 'A5D6A7' } },
      bottom: { style: 'thin', color: { argb: 'A5D6A7' } },
      right: { style: 'thin', color: { argb: 'A5D6A7' } }
    };

    wsResumen.mergeCells('A5:B5');
    wsResumen.getCell('A5').value = 'TOTAL TURNOS REGISTRADOS';
    wsResumen.getCell('A5').font = { size: 9, bold: true, color: { argb: '2D6A4F' } };
    wsResumen.getCell('A5').alignment = { horizontal: 'center', vertical: 'middle' };

    wsResumen.mergeCells('A6:B6');
    wsResumen.getCell('A6').value = totalTurnos;
    wsResumen.getCell('A6').font = { size: 18, bold: true, color: { argb: '1B4332' } };
    wsResumen.getCell('A6').alignment = { horizontal: 'center', vertical: 'middle' };

    wsResumen.mergeCells('C5:D5');
    wsResumen.getCell('C5').value = 'VOLUMEN TOTAL ENTREGADO (m³)';
    wsResumen.getCell('C5').font = { size: 9, bold: true, color: { argb: '2D6A4F' } };
    wsResumen.getCell('C5').alignment = { horizontal: 'center', vertical: 'middle' };

    wsResumen.mergeCells('C6:D6');
    wsResumen.getCell('C6').value = volTotal;
    wsResumen.getCell('C6').numFmt = '#,##0" m³"';
    wsResumen.getCell('C6').font = { size: 18, bold: true, color: { argb: '1B4332' } };
    wsResumen.getCell('C6').alignment = { horizontal: 'center', vertical: 'middle' };

    wsResumen.mergeCells('E5:G5');
    wsResumen.getCell('E5').value = 'COSTO TOTAL ACUMULADO';
    wsResumen.getCell('E5').font = { size: 9, bold: true, color: { argb: '2D6A4F' } };
    wsResumen.getCell('E5').alignment = { horizontal: 'center', vertical: 'middle' };

    wsResumen.mergeCells('E6:G6');
    wsResumen.getCell('E6').value = costoTotal;
    wsResumen.getCell('E6').numFmt = '"$"#,##0" CLP"';
    wsResumen.getCell('E6').font = { size: 18, bold: true, color: { argb: '1B4332' } };
    wsResumen.getCell('E6').alignment = { horizontal: 'center', vertical: 'middle' };

    ['A5', 'B5', 'A6', 'B6', 'C5', 'D5', 'C6', 'D6', 'E5', 'F5', 'G5', 'E6', 'F6', 'G6'].forEach(ref => {
      const c = wsResumen.getCell(ref);
      c.fill = cardFill;
      c.border = cardBorder;
    });

    const chartBase64 = this.generarGraficoTortaBase64(volumenesPorCultivo);
    if (chartBase64) {
      const imageId = workbook.addImage({
        base64: chartBase64,
        extension: 'png',
      });

      wsResumen.addImage(imageId, {
        tl: { col: 0, row: 8 },
        ext: { width: 600, height: 360 }
      });
    }

    // PESTAÑA 2: HISTORIAL DETALLADO
    const wsHistorial = workbook.addWorksheet('Historial Detallado');
    wsHistorial.views = [{ showGridLines: true }];

    wsHistorial.mergeCells('A1:H1');
    const hHeader = wsHistorial.getCell('A1');
    hHeader.value = 'REGISTRO HISTÓRICO DE TURNOS DE RIEGO - MONGO DB';
    hHeader.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFF' } };
    hHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '2D6A4F' } };
    hHeader.alignment = { horizontal: 'center', vertical: 'middle' };

    const headers = ['Fecha y Hora', 'Predio / Cuartel', 'Cultivo', 'Superficie', 'Caudal Asignado', 'Duración Turno', 'Volumen Cubicado', 'Costo Estimado'];
    const rowHeader = wsHistorial.addRow(headers);
    rowHeader.height = 25;

    rowHeader.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '1B4332' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });

    this.historial.forEach((h, idx) => {
      const fecha = new Date(h.fechaCreacion).toLocaleString('es-CL');
      const predio = h.nombrePredio || h.predio?.nombre || 'Sector Los Maitenes';
      const cultivo = h.cultivo || h.predio?.cultivo || 'Palto Hass';
      const superficie = h.superficieHa ?? h.predio?.superficieHa ?? null;
      const caudal = h.calculosHidraulicos?.caudalLitrosSeg || h.resultadosHidraulicos?.caudalLitrosSeg || 0;
      const duracion = h.liquidacionTurno ? `${h.liquidacionTurno.tiempoHoras}h ${h.liquidacionTurno.tiempoMinutos}m` : (h.gestionTurno?.tiempoFormateado || '0h 0m');
      const volumen = h.liquidacionTurno?.volumenM3 || h.gestionTurno?.volumenObjetivoM3 || 0;
      const costo = h.liquidacionTurno?.costoTotalCLP || h.gestionTurno?.costoTotalCLP || 0;

      const row = wsHistorial.addRow([fecha, predio, cultivo, superficie, caudal, duracion, volumen, costo]);
      row.height = 20;

      const isEven = idx % 2 === 0;
      const rowFill: ExcelJS.Fill = isEven
        ? { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F8FAFC' } }
        : { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF' } };

      row.eachCell((cell, colIndex) => {
        cell.fill = rowFill;
        cell.border = {
          top: { style: 'thin', color: { argb: 'E2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'E2E8F0' } },
          left: { style: 'thin', color: { argb: 'E2E8F0' } },
          right: { style: 'thin', color: { argb: 'E2E8F0' } }
        };

        if (colIndex === 1 || colIndex === 6) {
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        } else if (colIndex === 2 || colIndex === 3) {
          cell.alignment = { horizontal: 'left', vertical: 'middle' };
        } else {
          cell.alignment = { horizontal: 'right', vertical: 'middle' };
        }
      });

      row.getCell(4).numFmt = '0.0" Ha"';
      row.getCell(5).numFmt = '#,##0" L/s"';
      row.getCell(7).numFmt = '#,##0" m³"';
      row.getCell(8).numFmt = '"$"#,##0';
    });

    wsHistorial.columns.forEach(column => {
      let maxLen = 0;
      column.eachCell!({ includeEmpty: true }, cell => {
        const value = cell.value ? cell.value.toString() : '';
        if (value.length > maxLen) {
          maxLen = value.length;
        }
      });
      column.width = Math.max(maxLen + 4, 18);
    });

    // Generación del archivo .xlsx nativo
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `FLUMEN_Reporte_Ejecutivo_${new Date().toISOString().slice(0, 10)}.xlsx`;
    link.click();

    setTimeout(() => URL.revokeObjectURL(url), 100);
  }

  scrollHaciaHistorial(): void {
    if (isPlatformBrowser(this.platformId)) {
      document.getElementById('sec-historial')?.scrollIntoView();
    }
  }

  @HostListener('document:keydown.escape')
  cerrarVentanaActiva(): void {
    this.sidebarMovilAbierta = false;
  }

  abrirDetalle(seccion: SeccionDetalle): void {
    this.detalleActivo = seccion;
  }

  cerrarDetalle(): void {
    this.detalleActivo = null;
    this.turnoSeleccionado = undefined;
  }

  verTurnoGuardado(turno: TurnoHistorial): void {
    const liquidacion = turno.liquidacionTurno;
    this.turnoSeleccionado = {
      predio: turno.nombrePredio ?? turno.predio?.nombre ?? 'Sin predio registrado',
      fecha: turno.fechaCreacion,
      cultivo: turno.cultivo ?? turno.predio?.cultivo ?? 'Sin cultivo registrado',
      caudal: turno.calculosHidraulicos?.caudalLitrosSeg ?? turno.resultadosHidraulicos?.caudalLitrosSeg,
      volumen: liquidacion?.volumenM3 ?? turno.gestionTurno?.volumenObjetivoM3,
      costo: liquidacion?.costoTotalCLP ?? turno.gestionTurno?.costoTotalCLP,
      duracion: liquidacion
        ? `${liquidacion.tiempoHoras} h ${liquidacion.tiempoMinutos} min`
        : turno.gestionTurno?.tiempoFormateado ?? '—'
    };
    this.abrirDetalle('historial');
  }

  // Punto 4: Agenda de Reparto y Detección de Conflictos
  abrirModalAgenda(): void {
    this.errorAgenda = '';
    this.nuevoBloqueAgenda = {
      predio: this.nombrePredio,
      horaInicio: '09:00',
      caudalSolicitadoLps: this.caudalLps || 150,
      duracionHoras: Number(Math.max(0.5, this.tiempoTotalHoras).toFixed(1))
    };
    this.mostrarModalAgenda = true;
  }

  cerrarModalAgenda(): void {
    this.mostrarModalAgenda = false;
  }

  agregarBloqueAgenda(): void {
    const { predio, horaInicio, caudalSolicitadoLps, duracionHoras } = this.nuevoBloqueAgenda;
    if (!predio.trim() || !/^([01]\d|2[0-3]):[0-5]\d$/.test(horaInicio) ||
        !Number.isFinite(caudalSolicitadoLps) || caudalSolicitadoLps <= 0 ||
        !Number.isFinite(duracionHoras) || duracionHoras < 1 / 60 || duracionHoras > 24) {
      this.errorAgenda = 'Indica un predio, una hora, un caudal positivo y una duración entre 1 minuto y 24 horas.';
      return;
    }
    this.errorAgenda = '';
    const finMin = horaAMinutos(horaInicio) + Math.round(duracionHoras * 60);

    this.agendaTurnos.push({
      id: Date.now(),
      predio: predio.trim(),
      horaInicio,
      horaFin: minutosAHora(finMin),
      caudalLps: caudalSolicitadoLps,
      duracionHoras
    });

    this.agendaTurnos.sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
  }

  eliminarBloqueAgenda(id: number): void {
    this.agendaTurnos = this.agendaTurnos.filter(t => t.id !== id);
  }

  get analisisConflictosCanal(): {
    hayConflicto: boolean;
    picoCaudalLps: number;
    franjaCritica: string;
  } {
    const pico = calcularPicoCaudal(this.agendaTurnos);
    return {
      ...pico,
      hayConflicto: this.capacidadMaximaCanalLps > 0 && pico.picoCaudalLps > this.capacidadMaximaCanalLps
    };
  }

  // Modal de Configuración de Usuario
  abrirModalConfig(): void {
    this.errorConfig = '';
    this.usuarioEdit = {
      nombre: this.usuario.nombre || 'Regante',
      correo: this.usuario.correo || '',
      ocupacion: this.usuario.ocupacion || 'agricultor_particular',
      asociacion: this.usuario.asociacion || 'Canalistas Zona Central',
      tarifaM3CLP: this.tarifaM3CLP
    };
    this.mostrarModalConfig = true;
  }

  cerrarModalConfig(): void {
    this.mostrarModalConfig = false;
  }

  guardarConfigUsuario(): void {
    const tarifa = this.usuarioEdit.tarifaM3CLP;
    if (tarifa === null || !Number.isFinite(tarifa) || tarifa < 0) {
      this.errorConfig = 'Ingresa una tarifa válida de cero o más pesos por m³.';
      return;
    }
    this.usuario = {
      ...this.usuario,
      nombre: this.usuarioEdit.nombre.trim(),
      correo: this.usuarioEdit.correo.trim(),
      ocupacion: this.usuarioEdit.ocupacion,
      asociacion: this.usuarioEdit.asociacion.trim()
    };

    this.asignarEtiquetaOcupacion(this.usuario.ocupacion);
    this.tarifaM3CLP = tarifa;
    this.recalcular();

    if (isPlatformBrowser(this.platformId)) {
      this.authService.guardarPerfilLocal(this.usuario);
    }

    this.mensajeAlerta = '✓ Perfil actualizado en este navegador.';
    this.cerrarModalConfig();
  }
  cambiarModoInterfaz(modo: 'campo' | 'tecnico'): void {
    if (this.modoInterfaz === modo) return;
    this.modoInterfaz = modo;
    if (modo === 'campo') {
      this.pasoCampo = 1;
      this.errorCampo = '';
      this.mensajeAlerta = '';
      this.cambiarUnidadSuperficieCampo(this.unidadSuperficieCampo);
      this.canalCampo = {
        ancho: Number(this.anchoBase),
        tirante: Number(this.tiranteCm),
        pendiente: Number(this.pendientePorc),
        rugosidad: Number(this.rugosidadManning)
      };
    }
  }

  get compuertasCampoAbiertas(): number {
    return this.canaletas.filter(canaleta => canaleta.abierta !== false).length;
  }

  get duracionCampo(): string {
    if (this.volumenObjetivoM3 === 0) return 'Sin riego programado';
    if (this.tiempoTotalHoras === 0) return 'Sin caudal para el turno';
    if (this.horasTurno === 0 && this.minutosTurno === 0) return 'Menos de 1 minuto';
    if (this.horasTurno === 0) return `${this.minutosTurno} min`;
    return `${this.horasTurno} h ${this.minutosTurno} min`;
  }

  get turnoCampoEjecutable(): boolean {
    return this.volumenObjetivoM3 > 0 && this.tiempoTotalHoras > 0 && Number.isFinite(this.tiempoTotalHoras);
  }

  avanzarCampo(panel: HTMLElement): void {
    if (this.pasoCampo === 1) {
      if (this.areaCampoMetros(this.valorSuperficieCampo, this.unidadSuperficieCampo) === null) {
        this.errorCampo = 'Ingresa una superficie válida dentro del rango que admite el plano.';
        return;
      }
      this.pasoCampo = 2;
    } else if (this.pasoCampo === 2) {
      const { ancho, tirante, pendiente, rugosidad } = this.canalCampo;
      if (ancho === null || tirante === null || pendiente === null || rugosidad === null ||
          ![ancho, tirante, pendiente, rugosidad].every(Number.isFinite) ||
          ancho <= 0 || tirante < 0 || pendiente < 0 || rugosidad <= 0) {
        this.errorCampo = 'Ingresa un ancho mayor que cero, un tirante y una pendiente desde cero, y selecciona el material.';
        return;
      }
      this.anchoBase = ancho;
      this.tiranteCm = tirante;
      this.pendientePorc = pendiente;
      this.rugosidadManning = rugosidad;
      this.recalcular();
      this.pasoCampo = 3;
    }
    this.enfocarPasoCampo(panel);
  }

  volverCampo(panel: HTMLElement): void {
    this.pasoCampo = this.pasoCampo === 3 ? 2 : 1;
    this.enfocarPasoCampo(panel);
  }

  private enfocarPasoCampo(panel: HTMLElement): void {
    this.errorCampo = '';
    panel.focus();
    panel.scrollIntoView?.({ block: 'start' });
  }

  alternarCompuertaCampo(id: number): void {
    this.onCanaletasChange(this.canaletas.map(canaleta =>
      canaleta.id === id ? { ...canaleta, abierta: canaleta.abierta === false } : canaleta
    ));
  }

  seleccionarCultivoRapido(key: string): void {
    this.cultivoKey = key;
    this.recalcular();
  }

  cambiarUnidadSuperficieCampo(unidad: 'ha' | 'cuadras'): void {
    this.unidadSuperficieCampo = unidad;
    this.valorSuperficieCampo = Number((this.superficieHa / (unidad === 'ha' ? 1 : 1.5625)).toFixed(4));
  }

  private areaCampoMetros(valor: number | null, unidad: 'ha' | 'cuadras'): number | null {
    if (valor === null || !Number.isFinite(valor)) return null;
    const areaM2 = valor * (unidad === 'ha' ? 10000 : 15625);
    return areaM2 >= 1 && areaM2 <= 1500 * 2500 ? areaM2 : null;
  }

  ajustarSuperficieCampo(valor: number | null, unidad: 'ha' | 'cuadras'): void {
    this.valorSuperficieCampo = valor;
    const areaM2 = this.areaCampoMetros(valor, unidad);
    if (areaM2 === null) return;
    const proporcion = this.parcelaAnchoM / this.parcelaLargoM;
    const ancho = Math.max(1, areaM2 / 2500, Math.min(1500, areaM2, Math.sqrt(areaM2 * proporcion)));
    this.onDimensionesChange({ ancho, largo: Math.max(1, Math.min(2500, areaM2 / ancho)) });
    this.unidadSuperficieCampo = unidad;
    this.errorCampo = '';
  }

  escucharInstruccionVoz(): void {
    if (!isPlatformBrowser(this.platformId) || !('speechSynthesis' in window)) {
      alert('Tu navegador no soporta lectura por voz.');
      return;
    }

    window.speechSynthesis.cancel();

    const temperatura = this.climaService.datos()?.current?.['temperature_2m'];
    const lluvia = this.climaService.lluviaHoyManana;
    const climaTexto = lluvia !== null && lluvia >= 12
      ? 'Hay lluvia fuerte en el pronóstico para hoy y mañana.'
      : temperatura == null ? '' : `La temperatura actual estimada es de ${Math.round(temperatura)} grados.`;
    const superficie = this.superficieHa.toLocaleString('es-CL', { maximumFractionDigits: 4 });
    const duracion = this.horasTurno || this.minutosTurno
      ? `${this.horasTurno} horas y ${this.minutosTurno} minutos`
      : 'menos de un minuto';
    const texto = `Estimación de riego Flumen para ${this.nombrePredio}. ` +
      `Para ${superficie} hectáreas de ${this.cultivoActual.nombre}, ` +
      `el turno simulado dura ${duracion}. ` +
      `El costo estimado del turno es de ${this.costoTotalCLP} pesos. ${climaTexto}`;

    const utterance = new SpeechSynthesisUtterance(texto);
    utterance.lang = 'es-CL';
    utterance.rate = 0.95;
    window.speechSynthesis.speak(utterance);
  }

  enviarOrdenWhatsApp(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    const mensaje =
      `*TURNO ESTIMADO - FLUMEN*\n` +
      `📍 *Predio:* ${this.nombrePredio}\n` +
      `👤 *Regante:* ${this.usuario.nombre}\n` +
      `🌱 *Cultivo:* ${this.cultivoActual.nombre} (${this.superficieHa} Ha)\n` +
      `⏱️ *Duración estimada:* ${this.duracionCampo}\n` +
      `💧 *Caudal:* ${this.caudalLps} L/s | *Volumen:* ${this.volumenObjetivoM3.toLocaleString('es-CL')} m³\n` +
      `💰 *Valor estimado:* $${this.costoTotalCLP.toLocaleString('es-CL')} CLP`;

    const url = `https://wa.me/?text=${encodeURIComponent(mensaje)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  abrirModalIncidencia(): void {
    this.incidenciaCanal = { tipo: 'compuerta_trancada', descripcion: '' };
    this.mostrarModalIncidencia = true;
  }

  cerrarModalIncidencia(): void {
    this.mostrarModalIncidencia = false;
  }

  registrarIncidenciaCanal(): void {
    const etiquetas: Record<string, string> = {
      compuerta_trancada: 'Compuerta trancada o dañada',
      canal_obstruido: 'Canal tapado con ramas, basura o barro',
      sin_agua: 'Canal viene seco / falta de dotación',
      desborde_rotura: 'Desborde o derrumbe de borde en acequia'
    };

    this.incidenciasReportadas.unshift({
      id: Date.now(),
      fecha: new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }),
      predio: this.nombrePredio,
      tipoEtiqueta: etiquetas[this.incidenciaCanal.tipo] || 'Alerta en canal',
      descripcion: this.incidenciaCanal.descripcion.trim() || 'Sin observaciones adicionales'
    });

    this.mensajeAlerta = 'Aviso registrado en el panel durante esta sesión.';
    this.cerrarModalIncidencia();
  }
  cerrarSesion(): void {
    this.authService.cerrarSesion();
    this.router.navigate(['/login']);
  }
}
