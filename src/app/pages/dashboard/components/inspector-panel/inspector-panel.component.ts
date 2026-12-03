import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MATERIALES_CANAL, UbicacionCanal } from '../../models/dashboard.models';
import { CATALOGO_CULTIVOS_CHILE, CultivoExtendido } from '../../data/cultivos.data';
import { InfoTooltipComponent } from '../../../../components/info-tooltip/info-tooltip.component';

@Component({
  selector: 'app-inspector-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, InfoTooltipComponent],
  templateUrl: './inspector-panel.component.html',
  styleUrls: ['./inspector-panel.component.scss']
})
export class InspectorPanelComponent {
  @Input() nombrePredio: string = '';
  @Input() anchoM: number = 100;
  @Input() largoM: number = 200;
  @Input() superficieHa: number = 2.0;
  @Input() numCuarteles: number = 2;
  @Input() cultivoKey: string = 'palto';
  @Input() ubicacionCanal: UbicacionCanal = 'norte';
  @Input() anchoBase: number = 0.80;
  @Input() tiranteCm: number = 40;
  @Input() pendientePorc: number = 0.15;
  @Input() tarifaM3CLP: number = 22;
  @Input() rugosidadManning: number = 0.015;
  @Input() guardando: boolean = false;

  @Output() cambioParametros = new EventEmitter<any>();
  @Output() agregarCanaleta = new EventEmitter<void>();
  @Output() conmutarOrientacion = new EventEmitter<void>();
  @Output() guardarTurno = new EventEmitter<void>();

  tabActiva: 'agronomico' | 'hidraulica' = 'agronomico';
  readonly catalogos = CATALOGO_CULTIVOS_CHILE;
  readonly gruposCultivos = this.agruparCultivos();
  readonly materialesCanal = MATERIALES_CANAL;

  get dimensionesValidas(): boolean {
    return Number.isFinite(this.anchoM) && this.anchoM >= 1 && this.anchoM <= 1500 &&
      Number.isFinite(this.largoM) && this.largoM >= 1 && this.largoM <= 2500;
  }

  get cultivoSeleccionado(): CultivoExtendido {
    return this.catalogos[this.cultivoKey] || this.catalogos['palto'] || Object.values(this.catalogos)[0];
  }

  private agruparCultivos(): { subcategoria: string; items: { key: string; data: CultivoExtendido }[] }[] {
    const grupos: Record<string, { key: string; data: CultivoExtendido }[]> = {};

    Object.entries(this.catalogos).forEach(([key, data]) => {
      const grupo = data.subcategoria || 'Otros Cultivos';
      if (!grupos[grupo]) {
        grupos[grupo] = [];
      }
      grupos[grupo].push({ key, data });
    });

    return Object.entries(grupos).map(([subcategoria, items]) => ({
      subcategoria,
      items
    }));
  }

  emitirCambios(): void {
    this.cambioParametros.emit({
      nombrePredio: this.nombrePredio,
      anchoM: this.anchoM,
      largoM: this.largoM,
      cultivoKey: this.cultivoKey,
      ubicacionCanal: this.ubicacionCanal,
      anchoBase: this.anchoBase,
      tiranteCm: this.tiranteCm,
      pendientePorc: this.pendientePorc,
      tarifaM3CLP: this.tarifaM3CLP,
      rugosidadManning: this.rugosidadManning,
      numCuarteles: this.numCuarteles
    });
  }

  cambiarCultivo(): void {
    this.emitirCambios();
  }

  cambiarCuarteles(n: number): void {
    this.numCuarteles = n;
    this.emitirCambios();
  }

  setUbicacionCanal(p: UbicacionCanal): void {
    this.ubicacionCanal = p;
    this.emitirCambios();
  }

  onAgregarCanaleta(): void {
    this.agregarCanaleta.emit();
  }

  onConmutarOrientacion(): void {
    this.conmutarOrientacion.emit();
  }

  onGuardarTurno(): void {
    if (!this.dimensionesValidas) return;
    this.guardarTurno.emit();
  }
}
