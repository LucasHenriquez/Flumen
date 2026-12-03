import { calcularPicoCaudal } from './agenda';

describe('Pico simultáneo de caudal', () => {
  it('no acumula los turnos que coinciden con el turno largo en tramos distintos', () => {
    const resultado = calcularPicoCaudal([
      { horaInicio: '08:00', duracionHoras: 4, caudalLps: 100 },
      { horaInicio: '08:00', duracionHoras: 2, caudalLps: 150 },
      { horaInicio: '10:00', duracionHoras: 2, caudalLps: 80 },
    ]);
    expect(resultado).toEqual({ picoCaudalLps: 250, franjaCritica: '08:00 - 10:00' });
  });

  it('detecta un traslape después de medianoche', () => {
    const resultado = calcularPicoCaudal([
      { horaInicio: '23:00', duracionHoras: 2, caudalLps: 150 },
      { horaInicio: '00:30', duracionHoras: 1, caudalLps: 200 },
    ]);
    expect(resultado).toEqual({ picoCaudalLps: 350, franjaCritica: '00:30 - 01:00' });
  });
});
