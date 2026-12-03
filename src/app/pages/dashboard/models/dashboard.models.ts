export interface CultivoConfig {
  nombre: string;
  categoria: 'frutales_mayores' | 'frutales_menores' | 'vinedos' | 'hortalizas' | 'forrajeras';
  icono: string;
  laminaMm: number;        // Lámina neta de reposición recomendada (mm)
  kc: number;              // Coeficiente de cultivo FAO-56 / INIA en peak de temporada
  frecuenciaDias: number;  // Frecuencia típica de turno en verano
  colorSuelo: string;      // Tono de cuartel en el mapa
}

export interface CanaletaSecundaria {
  id: number;
  nombre: string;
  posicion: number;        // Fracción del eje del terreno, entre 0 y 1
  abierta: boolean;        // Estado de la compuerta
}

export interface CuartelSector {
  id: number;
  nombre: string;
  superficieHa: number;
  estado: 'Turno Activo' | 'En Espera' | 'Regado';
  porcentajeSuperficie: number;
}

export type OrientacionRed = 'vertical' | 'horizontal';
export type UbicacionCanal = 'norte' | 'sur' | 'este' | 'oeste';

export const MATERIALES_CANAL = [
  { rugosidad: 0.015, etiqueta: 'Hormigón liso' },
  { rugosidad: 0.02, etiqueta: 'Mampostería' },
  { rugosidad: 0.025, etiqueta: 'Tierra limpia' },
  { rugosidad: 0.035, etiqueta: 'Tierra con piedras o maleza' }
] as const;

export interface TurnoHistorial {
  fechaCreacion?: string;
  nombrePredio?: string;
  cultivo?: string;
  predio?: { nombre?: string; cultivo?: string };
  calculosHidraulicos?: { caudalLitrosSeg?: number };
  resultadosHidraulicos?: { caudalLitrosSeg?: number };
  liquidacionTurno?: {
    tiempoHoras: number;
    tiempoMinutos: number;
    volumenM3: number;
    costoTotalCLP: number;
  };
  gestionTurno?: {
    tiempoFormateado?: string;
    volumenObjetivoM3?: number;
    costoTotalCLP?: number;
  };
}
