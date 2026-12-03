import {
  Component,
  Input,
  Output,
  EventEmitter,
  ViewChild,
  ElementRef,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  HostListener,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  CultivoConfig,
  CanaletaSecundaria,
  UbicacionCanal,
  OrientacionRed,
} from '../../models/dashboard.models';
import { DashboardIconComponent } from '../dashboard-icon.component';

export interface BoundingBoxGeom {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PuntoPlano {
  x: number;
  y: number;
}

@Component({
  selector: 'app-cad-canvas',
  standalone: true,
  imports: [CommonModule, DashboardIconComponent],
  templateUrl: './cad-canvas.component.html',
  styleUrls: ['./cad-canvas.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CadCanvasComponent {
  @ViewChild('svgElement', { static: true }) svgElementRef!: ElementRef<SVGSVGElement>;

  @Input() anchoM: number = 100;
  @Input() largoM: number = 200;
  @Input() superficieHa: number = 2.0;
  @Input() pendientePorc: number = 0.15;
  @Input() caudalLps: number = 0;
  @Input() rugosidadManning: number = 0.015;

  @Input() cultivo: CultivoConfig = {
    nombre: 'Palto Hass',
    categoria: 'frutales_mayores',
    icono: '🥑',
    laminaMm: 52,
    kc: 0.85,
    frecuenciaDias: 6,
    colorSuelo: '#1b4332',
  };

  @Input() canaletas: CanaletaSecundaria[] = [];
  @Input() ubicacionCanal: UbicacionCanal = 'norte';
  @Input() orientacionRegaderas: OrientacionRed = 'vertical';
  @Input() posicionCanalMatriz = 0;
  @Input() numCuarteles: number = 2;

  @Output() posicionCanalMatrizChange = new EventEmitter<number>();
  @Output() canaletasChange = new EventEmitter<CanaletaSecundaria[]>();
  @Output() dimensionesChange = new EventEmitter<{ ancho: number; largo: number }>();
  @Output() eliminarCanaleta = new EventEmitter<number>();

  readonly MAX_M_ANCHO = 1500;
  readonly MAX_M_LARGO = 2500;

  arrastrando = false;
  tipoArrastre:
    | 'canal-matriz'
    | 'canaleta-item'
    | 'terreno-width'
    | 'terreno-height'
    | 'terreno-corner'
    | null = null;
  indiceCanaletaActiva = -1;
  private punteroActivo: number | null = null;
  canaletaSeleccionadaId: number | null = null;
  zoom = 100;
  modoMedicion = false;
  ajustarEsquinas = true;
  mostrarCuarteles = true;
  mostrarRelieve = false;
  puntoA: PuntoPlano | null = null;
  puntoB: PuntoPlano | null = null;

  private readonly esquinas: readonly PuntoPlano[] = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
  ];

  dragOffset = 0;
  initialAnchoM = 100;
  initialLargoM = 200;
  initialMouseSvgX = 0;
  initialMouseSvgY = 0;
  private escalaInicial = 1;
  private transformacionInicial: DOMMatrix | null = null;

  constructor(private cdr: ChangeDetectorRef) {}

  trackByCanaleta(_index: number, item: CanaletaSecundaria): number {
    return item.id;
  }

  get compuertasAbiertas(): number {
    return this.canaletas.filter((canaleta) => canaleta.abierta !== false).length;
  }

  get mostrarRotulosCuartel(): boolean {
    const { h } = this.geom;
    const filas = this.numCuarteles >= 4 ? 2 : 1;
    return this.anchoRotuloCuartel >= 92 && h / filas >= 52;
  }

  get anchoRotuloCuartel(): number {
    const columnas = this.numCuarteles === 6 ? 3 : this.numCuarteles > 1 ? 2 : 1;
    return Math.min(140, this.geom.w / columnas - 10);
  }

  get mostrarNumerosCanaletas(): boolean {
    return this.ejeCanaleta.longitud >= Math.max(24, this.canaletas.length * 25);
  }

  private readonly lienzo = { ancho: 1100, alto: 680, margenX: 138, margenY: 104 };

  get escala(): number {
    const { ancho, alto, margenX, margenY } = this.lienzo;
    return Math.min((ancho - 2 * margenX) / this.anchoM, (alto - 2 * margenY) / this.largoM);
  }

  get geom(): BoundingBoxGeom {
    const w = this.anchoM * this.escala;
    const h = this.largoM * this.escala;
    return { x: (this.lienzo.ancho - w) / 2, y: (this.lienzo.alto - h) / 2, w, h };
  }

  get marcoVista(): BoundingBoxGeom {
    const w = (this.lienzo.ancho * 100) / this.zoom;
    const h = (this.lienzo.alto * 100) / this.zoom;
    return { x: (this.lienzo.ancho - w) / 2, y: (this.lienzo.alto - h) / 2, w, h };
  }

  get vistaPlano(): string {
    const { x, y, w, h } = this.marcoVista;
    return `${x} ${y} ${w} ${h}`;
  }

  get reglaEscala(): { metros: number; longitud: number; x: number; y: number } {
    const marco = this.marcoVista;
    const objetivo = (marco.w * 0.14) / this.escala;
    const magnitud = 10 ** Math.floor(Math.log10(objetivo));
    const candidatos = [5, 2, 1].map((valor) => valor * magnitud);
    const metros = candidatos.find((valor) => valor <= objetivo) ?? magnitud;
    return { metros, longitud: metros * this.escala, x: marco.x + 28, y: marco.y + marco.h - 26 };
  }

  cambiarZoom(paso: number): void {
    this.zoom = Math.min(150, Math.max(100, this.zoom + paso));
  }

  get medicion(): { distancia: number; ancho: number; largo: number } | null {
    if (!this.puntoA || !this.puntoB) return null;
    const ancho = Math.abs(this.puntoB.x - this.puntoA.x) * this.anchoM;
    const largo = Math.abs(this.puntoB.y - this.puntoA.y) * this.largoM;
    return { distancia: Math.hypot(ancho, largo), ancho, largo };
  }

  puntoSobrePlano(punto: PuntoPlano): PuntoPlano {
    const { x, y, w, h } = this.geom;
    return { x: x + punto.x * w, y: y + punto.y * h };
  }

  marcarPunto(event: MouseEvent): void {
    if (!this.modoMedicion) return;
    const { x, y, w, h } = this.geom;
    const coordenada = this.getSvgCoordinates(event);
    let punto = {
      x: Math.max(0, Math.min(1, (coordenada.x - x) / w)),
      y: Math.max(0, Math.min(1, (coordenada.y - y) / h)),
    };
    const transformacion = this.svgElementRef.nativeElement.getScreenCTM();
    if (this.ajustarEsquinas && transformacion) {
      let distanciaMinima = 12;
      for (const esquina of this.esquinas) {
        const enPlano = this.puntoSobrePlano(esquina);
        const enPantalla = new DOMPoint(enPlano.x, enPlano.y).matrixTransform(transformacion);
        const distancia = Math.hypot(event.clientX - enPantalla.x, event.clientY - enPantalla.y);
        if (distancia <= distanciaMinima) {
          punto = esquina;
          distanciaMinima = distancia;
        }
      }
    }

    if (this.puntoA && !this.puntoB) {
      this.puntoB = punto;
    } else {
      this.puntoA = punto;
      this.puntoB = null;
    }
  }

  medirDiagonal(): void {
    this.modoMedicion = true;
    this.puntoA = this.esquinas[0];
    this.puntoB = this.esquinas[3];
  }

  limpiarMedicion(): void {
    this.puntoA = null;
    this.puntoB = null;
  }

  private get ejeCanaleta(): { origen: number; longitud: number } {
    const { x, y, w, h } = this.geom;
    return this.orientacionRegaderas === 'vertical'
      ? { origen: x, longitud: w }
      : { origen: y, longitud: h };
  }

  private get ejeMatriz(): { origen: number; longitud: number } {
    const { x, y, w, h } = this.geom;
    return this.ubicacionCanal === 'norte' || this.ubicacionCanal === 'sur'
      ? { origen: y, longitud: h }
      : { origen: x, longitud: w };
  }

  coordenadaCanaleta(canaleta: CanaletaSecundaria): number {
    const { origen, longitud } = this.ejeCanaleta;
    return origen + longitud * canaleta.posicion;
  }

  distanciaCanaleta(canaleta: CanaletaSecundaria): number {
    return (
      canaleta.posicion * (this.orientacionRegaderas === 'vertical' ? this.anchoM : this.largoM)
    );
  }

  moverCanaleta(index: number, desplazamientoMetros: number): void {
    const canaleta = this.canaletas[index];
    if (!canaleta) return;
    this.canaletaSeleccionadaId = canaleta.id;
    this.cambiarPosicionCanaleta(
      index,
      this.coordenadaCanaleta(canaleta) + desplazamientoMetros * this.escala,
    );
  }

  private cambiarPosicionCanaleta(index: number, coordenada: number): void {
    const { origen, longitud } = this.ejeCanaleta;
    const posicion = Math.max(0.02, Math.min(0.98, (coordenada - origen) / longitud));
    if (this.canaletas[index].posicion === posicion) return;
    this.canaletasChange.emit(
      this.canaletas.map((canaleta, i) => (i === index ? { ...canaleta, posicion } : canaleta)),
    );
  }

  get canalMatrizPosCalculada(): number {
    const { origen, longitud } = this.ejeMatriz;
    return origen + this.posicionCanalMatriz * longitud;
  }

  get canaletasConectadasEnCroquis(): boolean {
    const matrizHorizontal = this.ubicacionCanal === 'norte' || this.ubicacionCanal === 'sur';
    return matrizHorizontal === (this.orientacionRegaderas === 'vertical');
  }

  get entradaCanaleta(): number {
    if (this.canaletasConectadasEnCroquis) return this.canalMatrizPosCalculada;
    return this.orientacionRegaderas === 'vertical' ? this.geom.y : this.geom.x;
  }

  get salidaCanaleta(): number {
    const { x, y, w, h } = this.geom;
    if (this.orientacionRegaderas === 'vertical') {
      return this.ubicacionCanal === 'sur' ? y : y + h;
    }
    return this.ubicacionCanal === 'este' ? x : x + w;
  }

  getSvgCoordinates(event: MouseEvent): { x: number; y: number } {
    const svg = this.svgElementRef.nativeElement;
    const pt = svg.createSVGPoint();
    pt.x = event.clientX;
    pt.y = event.clientY;
    const ctm = this.transformacionInicial ?? svg.getScreenCTM();
    if (ctm) {
      const transformed = pt.matrixTransform(ctm.inverse());
      return { x: transformed.x, y: transformed.y };
    }
    return { x: event.clientX, y: event.clientY };
  }

  iniciarArrastreCanalMatriz(event: PointerEvent): void {
    if (!this.capturarPuntero(event)) return;

    this.arrastrando = true;
    this.tipoArrastre = 'canal-matriz';
    const coords = this.getSvgCoordinates(event);

    if (this.ubicacionCanal === 'norte' || this.ubicacionCanal === 'sur') {
      this.dragOffset = coords.y - this.canalMatrizPosCalculada;
    } else {
      this.dragOffset = coords.x - this.canalMatrizPosCalculada;
    }
  }

  iniciarArrastreCanaleta(index: number, event: PointerEvent): void {
    if (!this.canaletas[index] || !this.capturarPuntero(event)) return;
    this.canaletaSeleccionadaId = this.canaletas[index].id;

    this.arrastrando = true;
    this.tipoArrastre = 'canaleta-item';
    this.indiceCanaletaActiva = index;
    const coords = this.getSvgCoordinates(event);

    if (this.orientacionRegaderas === 'vertical') {
      this.dragOffset = coords.x - this.coordenadaCanaleta(this.canaletas[index]);
    } else {
      this.dragOffset = coords.y - this.coordenadaCanaleta(this.canaletas[index]);
    }
  }

  iniciarArrastreTerreno(
    tipo: 'terreno-width' | 'terreno-height' | 'terreno-corner',
    event: PointerEvent,
  ): void {
    if (!this.capturarPuntero(event)) return;

    this.arrastrando = true;
    this.tipoArrastre = tipo;
    this.escalaInicial = this.escala;
    this.transformacionInicial = this.svgElementRef.nativeElement.getScreenCTM();
    const coords = this.getSvgCoordinates(event);
    this.initialMouseSvgX = coords.x;
    this.initialMouseSvgY = coords.y;
    this.initialAnchoM = this.anchoM;
    this.initialLargoM = this.largoM;
  }

  private capturarPuntero(event: PointerEvent): boolean {
    if (this.modoMedicion || !event.isPrimary || event.button !== 0 || this.punteroActivo !== null)
      return false;
    this.svgElementRef.nativeElement.setPointerCapture(event.pointerId);
    this.punteroActivo = event.pointerId;
    event.stopPropagation();
    event.preventDefault();
    return true;
  }

  @HostListener('window:pointermove', ['$event'])
  onWindowPointerMove(event: PointerEvent): void {
    if (event.pointerId !== this.punteroActivo || !this.arrastrando || !this.tipoArrastre) return;

    const coords = this.getSvgCoordinates(event);

    if (this.tipoArrastre === 'canal-matriz') {
      const horizontal = this.ubicacionCanal === 'norte' || this.ubicacionCanal === 'sur';
      const coordenada = (horizontal ? coords.y : coords.x) - this.dragOffset;
      const { origen, longitud } = this.ejeMatriz;
      this.posicionCanalMatriz = Math.max(0, Math.min(1, (coordenada - origen) / longitud));
      this.posicionCanalMatrizChange.emit(this.posicionCanalMatriz);
      return;
    }

    if (this.tipoArrastre === 'canaleta-item' && this.indiceCanaletaActiva >= 0) {
      const c = this.canaletas[this.indiceCanaletaActiva];
      if (c) {
        const posicion = this.orientacionRegaderas === 'vertical' ? coords.x : coords.y;
        this.cambiarPosicionCanaleta(this.indiceCanaletaActiva, posicion - this.dragOffset);
      }
      return;
    }

    if (this.tipoArrastre && this.tipoArrastre.startsWith('terreno')) {
      const deltaX = coords.x - this.initialMouseSvgX;
      const deltaY = coords.y - this.initialMouseSvgY;

      let nuevoAncho = this.initialAnchoM;
      let nuevoLargo = this.initialLargoM;

      if (this.tipoArrastre === 'terreno-width' || this.tipoArrastre === 'terreno-corner') {
        nuevoAncho = Math.round(this.initialAnchoM + deltaX / this.escalaInicial);
        nuevoAncho = Math.max(1, Math.min(this.MAX_M_ANCHO, nuevoAncho));
      }

      if (this.tipoArrastre === 'terreno-height' || this.tipoArrastre === 'terreno-corner') {
        nuevoLargo = Math.round(this.initialLargoM + deltaY / this.escalaInicial);
        nuevoLargo = Math.max(1, Math.min(this.MAX_M_LARGO, nuevoLargo));
      }

      if (Math.abs(nuevoAncho - this.anchoM) >= 2 || Math.abs(nuevoLargo - this.largoM) >= 2) {
        this.dimensionesChange.emit({ ancho: nuevoAncho, largo: nuevoLargo });
        this.cdr.markForCheck();
      }
    }
  }

  @HostListener('window:pointerup', ['$event'])
  @HostListener('window:pointercancel', ['$event'])
  onWindowPointerUp(event: PointerEvent): void {
    if (event.pointerId !== this.punteroActivo) return;
    this.punteroActivo = null;
    this.transformacionInicial = null;
    this.arrastrando = false;
    this.tipoArrastre = null;
    this.indiceCanaletaActiva = -1;
    this.cdr.markForCheck();
  }

  toggleCompuerta(index: number, event?: MouseEvent): void {
    event?.stopPropagation();
    const actual = this.canaletas[index];
    if (actual) {
      this.canaletaSeleccionadaId = actual.id;
      const estaAbierta = actual.abierta !== false;
      const actualizadas = this.canaletas.map((item, idx) =>
        idx === index ? { ...item, abierta: !estaAbierta } : item,
      );
      this.canaletas = actualizadas;
      this.canaletasChange.emit(actualizadas);
      this.cdr.markForCheck();
    }
  }

  onEliminarCanaleta(index: number, event: MouseEvent): void {
    event.stopPropagation();
    event.preventDefault();
    this.eliminarCanaleta.emit(index);
  }

  curvaNivel(fraccionY: number): string {
    const g = this.geom;
    const yBase = g.y + g.h * fraccionY;
    const amp = Math.min(14, g.h * 0.05);
    return `M ${g.x} ${yBase} Q ${g.x + g.w * 0.35} ${yBase - amp} ${g.x + g.w * 0.65} ${yBase + amp} T ${g.x + g.w} ${yBase}`;
  }

  get lineasDivision(): Array<{ x1: number; y1: number; x2: number; y2: number }> {
    const g = this.geom;
    const lines = [];

    if (this.numCuarteles === 2) {
      lines.push({ x1: g.x + g.w / 2, y1: g.y, x2: g.x + g.w / 2, y2: g.y + g.h });
    } else if (this.numCuarteles === 4) {
      lines.push({ x1: g.x + g.w / 2, y1: g.y, x2: g.x + g.w / 2, y2: g.y + g.h });
      lines.push({ x1: g.x, y1: g.y + g.h / 2, x2: g.x + g.w, y2: g.y + g.h / 2 });
    } else if (this.numCuarteles === 6) {
      lines.push({ x1: g.x + g.w * 0.333, y1: g.y, x2: g.x + g.w * 0.333, y2: g.y + g.h });
      lines.push({ x1: g.x + g.w * 0.666, y1: g.y, x2: g.x + g.w * 0.666, y2: g.y + g.h });
      lines.push({ x1: g.x, y1: g.y + g.h / 2, x2: g.x + g.w, y2: g.y + g.h / 2 });
    }
    return lines;
  }

  get sectoresCuarteles(): Array<{
    nombre: string;
    superficieHa: number;
    posX: number;
    posY: number;
  }> {
    const g = this.geom;
    const sectors = [];
    const n = Math.max(1, this.numCuarteles || 1);
    const haSector = Number((this.superficieHa / n).toFixed(2));

    if (n === 1) {
      sectors.push({
        nombre: 'Cuartel 1',
        superficieHa: haSector,
        posX: g.x + g.w / 2,
        posY: g.y + g.h / 2,
      });
    } else if (n === 2) {
      sectors.push({
        nombre: 'Cuartel 1',
        superficieHa: haSector,
        posX: g.x + g.w * 0.25,
        posY: g.y + g.h / 2,
      });
      sectors.push({
        nombre: 'Cuartel 2',
        superficieHa: haSector,
        posX: g.x + g.w * 0.75,
        posY: g.y + g.h / 2,
      });
    } else if (n === 4) {
      sectors.push({
        nombre: 'Cuartel 1',
        superficieHa: haSector,
        posX: g.x + g.w * 0.25,
        posY: g.y + g.h * 0.25,
      });
      sectors.push({
        nombre: 'Cuartel 2',
        superficieHa: haSector,
        posX: g.x + g.w * 0.75,
        posY: g.y + g.h * 0.25,
      });
      sectors.push({
        nombre: 'Cuartel 3',
        superficieHa: haSector,
        posX: g.x + g.w * 0.25,
        posY: g.y + g.h * 0.75,
      });
      sectors.push({
        nombre: 'Cuartel 4',
        superficieHa: haSector,
        posX: g.x + g.w * 0.75,
        posY: g.y + g.h * 0.75,
      });
    } else if (n === 6) {
      for (let i = 0; i < 6; i++) {
        const col = i % 3;
        const row = Math.floor(i / 3);
        sectors.push({
          nombre: `Sector ${i + 1}`,
          superficieHa: haSector,
          posX: g.x + g.w * (col * 0.333 + 0.166),
          posY: g.y + g.h * (row * 0.5 + 0.25),
        });
      }
    }
    return sectors;
  }
}
