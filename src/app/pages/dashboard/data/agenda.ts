interface BloqueAgenda {
  horaInicio: string;
  duracionHoras: number;
  caudalLps: number;
}

const minutosDia = 24 * 60;

export function horaAMinutos(hora: string): number {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
}

export function minutosAHora(totalMin: number): string {
  const minuto = totalMin % minutosDia;
  const hora = String(Math.floor(minuto / 60)).padStart(2, '0');
  return `${hora}:${String(minuto % 60).padStart(2, '0')}`;
}

export function calcularPicoCaudal(turnos: readonly BloqueAgenda[]) {
  const cambios = new Map([[0, 0], [minutosDia, 0]]);
  const registrarTramo = (inicio: number, fin: number, caudal: number) => {
    cambios.set(inicio, (cambios.get(inicio) ?? 0) + caudal);
    cambios.set(fin, (cambios.get(fin) ?? 0) - caudal);
  };

  for (const turno of turnos) {
    const inicio = horaAMinutos(turno.horaInicio);
    const fin = inicio + Math.round(turno.duracionHoras * 60);
    registrarTramo(inicio, Math.min(fin, minutosDia), turno.caudalLps);
    if (fin > minutosDia) registrarTramo(0, fin - minutosDia, turno.caudalLps);
  }

  let caudal = 0;
  let picoCaudalLps = 0;
  let franjaCritica = '';
  const minutos = [...cambios.keys()].filter(minuto => minuto === 0 || minuto === minutosDia ||
    cambios.get(minuto) !== 0).sort((a, b) => a - b);

  for (let i = 0; i < minutos.length - 1; i++) {
    caudal += cambios.get(minutos[i])!;
    if (caudal > picoCaudalLps) {
      picoCaudalLps = caudal;
      franjaCritica = `${minutosAHora(minutos[i])} - ${minutosAHora(minutos[i + 1])}`;
    }
  }
  return { picoCaudalLps, franjaCritica };
}
