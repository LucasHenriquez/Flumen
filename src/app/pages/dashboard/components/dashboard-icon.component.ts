import { Component, input } from '@angular/core';

const paths = {
  resumen: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  simulador: 'M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-6 0v6',
  clima: 'M5 16a4 4 0 0 1 .6-8A6 6 0 0 1 17 9a3.5 3.5 0 1 1 1.5 7H5zM9 19l-1 2m5-2-1 2m5-2-1 2',
  historial: 'M5 3h10l4 4v14H5zM15 3v5h4M8 12h8m-8 4h8',
  perfil: 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
  reloj: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 5v5l3 2',
  caudal: 'M3 7h18M3 12h14m-3-3 3 3-3 3M3 17h18',
  volumen: 'M12 3c4.7 5.5 7 8.8 7 12a7 7 0 1 1-14 0c0-3.2 2.3-6.5 7-12Z',
  costo: 'M12 2v20m4-16H9a3 3 0 0 0 0 6h6a3 3 0 0 1 0 6H7',
  comparar: 'M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4',
  agenda: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
  orden: 'M6 3h9l3 3v15H6zM14 3v4h4M9 12h6m-6 4h6',
  aviso: 'M12 3 2 20h20L12 3Zm0 6v4m0 3v.5',
  estado: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM7.5 12l3 3 6-6',
  regla: 'M3 8h18v8H3zM7 8v4m5-4v3m5-3v4',
  detalle: 'M8 16 16 8M8 8h8v8',
};

@Component({
  selector: 'app-dashboard-icon',
  template: `
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path [attr.d]="trazos[nombre()]" />
    </svg>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        inline-size: 1.15rem;
        block-size: 1.15rem;
        flex: 0 0 auto;
      }
      svg {
        inline-size: 100%;
        block-size: 100%;
      }
    `,
  ],
})
export class DashboardIconComponent {
  readonly nombre = input.required<keyof typeof paths>();
  readonly trazos = paths;
}
