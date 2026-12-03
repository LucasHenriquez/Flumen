import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ClimaService, ZONAS_AGRICOLAS_CHILE } from '../../../services/clima.service';

@Component({
  selector: 'app-clima-page',
  imports: [DatePipe, DecimalPipe, FormsModule, RouterLink],
  templateUrl: './clima-page.component.html',
  styleUrl: './clima-page.component.scss',
})
export class ClimaPageComponent {
  readonly clima = inject(ClimaService);
  readonly grupos = Object.entries(
    ZONAS_AGRICOLAS_CHILE.reduce<Record<string, typeof ZONAS_AGRICOLAS_CHILE>>((grupos, zona) => {
      (grupos[zona.provincia] ??= []).push(zona);
      return grupos;
    }, {}),
  );

  readonly actualidad = computed(() => {
    const actual = this.clima.datos()?.current;
    if (!actual) return null;
    return {
      fecha: actual.time,
      estado: this.descripcion(actual['weather_code']),
      temperatura: actual['temperature_2m'],
      sensacion: actual['apparent_temperature'],
      humedad: actual['relative_humidity_2m'],
      viento: actual['wind_speed_10m'],
      rafagas: actual['wind_gusts_10m'],
    };
  });

  readonly dias = computed(() => {
    const serie = this.clima.datos()?.daily;
    return (
      serie?.time.map((fecha, i) => ({
        fecha,
        estado: this.descripcion(serie['weather_code']?.[i]),
        min: serie['temperature_2m_min']?.[i],
        max: serie['temperature_2m_max']?.[i],
        probabilidad: serie['precipitation_probability_max']?.[i],
        lluvia: serie['precipitation_sum']?.[i],
        rafagas: serie['wind_gusts_10m_max']?.[i],
        et0: serie['et0_fao_evapotranspiration']?.[i],
      })) ?? []
    );
  });

  readonly horas = computed(() => {
    const datos = this.clima.datos();
    const serie = datos?.hourly;
    const actual = datos?.current?.time;
    if (!serie || !actual) return [];
    const inicio = serie.time.findIndex((fecha) => fecha >= actual);
    if (inicio < 0) return [];
    return serie.time.slice(inicio, inicio + 24).map((fecha, indice) => {
      const i = inicio + indice;
      return {
        fecha,
        temperatura: serie['temperature_2m']?.[i],
        humedad: serie['relative_humidity_2m']?.[i],
        probabilidad: serie['precipitation_probability']?.[i],
        lluvia: serie['precipitation']?.[i],
        viento: serie['wind_speed_10m']?.[i],
      };
    });
  });

  private descripcion(codigo?: number | null): string {
    if (codigo == null) return 'Sin datos';
    if (codigo === 0) return 'Despejado';
    if (codigo === 1) return 'Mayormente despejado';
    if (codigo === 2) return 'Parcialmente nublado';
    if (codigo === 3) return 'Cubierto';
    if ([45, 48].includes(codigo)) return 'Niebla';
    if ([51, 53, 55, 56, 57].includes(codigo)) return 'Llovizna';
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(codigo)) return 'Lluvia';
    if ([71, 73, 75, 77, 85, 86].includes(codigo)) return 'Nieve';
    if ([95, 96, 99].includes(codigo)) return 'Tormenta';
    return 'Sin clasificación';
  }
}
