import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TurnoHistorial } from '../../models/dashboard.models';

@Component({
  selector: 'app-turnos-history',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './turnos-history.component.html',
  styleUrls: ['./turnos-history.component.scss']
})
export class TurnosHistoryComponent {
  @Input() historial: any[] = [];
  @Input() cargando = false;
  @Input() error = '';
  @Output() reintentar = new EventEmitter<void>();
  @Output() exportar = new EventEmitter<void>();
  @Output() verDetalle = new EventEmitter<TurnoHistorial>();
  @Output() eliminarRegistro = new EventEmitter<string>();

  onEliminar(id: string): void {
    this.eliminarRegistro.emit(id);
  }
}
