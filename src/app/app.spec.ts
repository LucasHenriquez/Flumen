import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { App } from './app';
import { routes } from './app.routes';
import { AuthService } from './services/auth.service';

describe('Flumen', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter(routes)],
    });
  });

  it('renderiza la página de inicio con acceso a la ventanilla de riego', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/');
    await fixture.whenStable();
    const pagina = fixture.nativeElement as HTMLElement;
    expect(pagina.querySelector('app-navbar')).not.toBeNull();
    expect(pagina.querySelector('a[href="/calculadora"]')?.textContent).toContain('Ventanilla de Riego');
  });

  it('renderiza los formularios de acceso y registro', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const router = TestBed.inject(Router);
    const pagina = fixture.nativeElement as HTMLElement;

    await router.navigateByUrl('/login');
    await fixture.whenStable();
    expect(pagina.querySelector('input[autocomplete="current-password"]')).not.toBeNull();

    await router.navigateByUrl('/register');
    await fixture.whenStable();
    expect(pagina.querySelector('input[autocomplete="new-password"]')).not.toBeNull();
  });

  it('abre Clima por su enlace directo y conserva el ajuste al volver al resumen', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const api = TestBed.inject(HttpTestingController);
    const pagina = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await router.navigateByUrl('/dashboard/clima');
    fixture.detectChanges();

    api.expectOne('/api/calculos').flush({ success: true, data: [] });
    const pronostico = api.expectOne(req => req.url === 'https://api.open-meteo.com/v1/forecast');
    expect(pronostico.request.params.get('forecast_days')).toBe('7');
    pronostico.flush({
      current: { time: '2026-12-02T14:00', temperature_2m: 22, weather_code: 0 },
      daily: { time: ['2026-12-02', '2026-12-03'], precipitation_sum: [2, 4] },
      hourly: { time: ['2026-12-02T14:00', '2026-12-02T15:00'], temperature_2m: [22, 23] }
    });
    await fixture.whenStable();
    expect(pagina.querySelector('h1')?.textContent).toBe('Clima agrícola');
    expect(pagina.querySelector('#simulador-heading')).toBeNull();
    expect(pagina.querySelector('.horas tbody')?.children.length).toBe(2);

    pagina.querySelector<HTMLButtonElement>('.riego button')!.click();
    await fixture.whenStable();
    await router.navigateByUrl('/dashboard');
    await fixture.whenStable();
    expect(pagina.querySelector('h1')?.textContent).toBe('Planificación de riego');
    expect(pagina.textContent).toContain('Ajuste activo en la simulación');
    expect(pagina.querySelector('.top-kpi-bar .kpi-card:nth-child(3) .value')?.textContent).toContain('624');
    api.verify();
  });

  it('guía el modo Campo, valida las mediciones y evita guardar un turno sin caudal', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const api = TestBed.inject(HttpTestingController);
    const pagina = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await router.navigateByUrl('/dashboard/simulador');
    fixture.detectChanges();
    api.expectOne('/api/calculos').flush({ success: true, data: [] });
    api.expectOne(req => req.url.startsWith('https://api.open-meteo.com/')).flush({});
    await fixture.whenStable();

    const pulsar = async (etiqueta: string) => {
      const boton = [...pagina.querySelectorAll<HTMLButtonElement>('button')]
        .find(item => item.textContent?.trim() === etiqueta)!;
      boton.click();
      await fixture.whenStable();
    };
    const ingresar = async (selector: string, valor: string) => {
      const input = pagina.querySelector<HTMLInputElement>(selector)!;
      input.value = valor;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await fixture.whenStable();
    };

    await pulsar('Campo');
    expect(pagina.querySelector('#campo-titulo-1')).not.toBeNull();
    expect(pagina.querySelector('#campo-titulo-2')).toBeNull();
    await ingresar('#campo-superficie', '');
    await pulsar('Medir el canal');
    expect(pagina.querySelector('.campo-error')?.textContent).toContain('superficie válida');
    await ingresar('#campo-superficie', '1.5');
    await pulsar('Medir el canal');
    expect(pagina.querySelector('#campo-titulo-2')).not.toBeNull();

    await ingresar('#campo-ancho', '0');
    await pulsar('Ver resultado');
    expect(pagina.querySelector('.campo-error')?.textContent).toContain('ancho mayor que cero');
    await ingresar('#campo-ancho', '0.8');
    await ingresar('#campo-tirante', '0');
    await pulsar('Ver resultado');
    expect(pagina.querySelector('.campo-resultado strong')?.textContent).toContain('Sin caudal');
    expect(pagina.querySelector<HTMLButtonElement>('.campo-navegacion .button-primary')?.disabled).toBe(true);

    await pulsar('Atrás');
    await ingresar('#campo-tirante', '35');
    await pulsar('Ver resultado');
    await pulsar('Guardar turno');
    const guardado = api.expectOne({ method: 'POST', url: '/api/calculos' });
    expect(guardado.request.body.parametrosCanal.tirante).toBe(35);
    expect(guardado.request.body.liquidacionTurno.volumenM3).toBe(780);
    guardado.flush({ success: true, data: {} });
    api.expectOne({ method: 'GET', url: '/api/calculos' }).flush({ success: true, data: [] });
    await fixture.whenStable();
    expect(pagina.querySelector('.campo-feedback')?.textContent).toContain('Turno guardado');
    api.verify();
  });

  it('abre la ventanilla y guarda el turno con el formato de la API existente', async () => {
    const router = TestBed.inject(Router);
    const api = TestBed.inject(HttpTestingController);
    const auth = TestBed.inject(AuthService);
    const id = '000000000000000000000001';
    vi.spyOn(auth, 'obtenerToken').mockReturnValue('sesion-de-prueba');
    vi.spyOn(auth, 'obtenerPerfilLocal').mockReturnValue({
      id, nombre: 'Regante', correo: 'regante@example.test', ocupacion: 'agricultor_particular'
    });
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await router.navigateByUrl('/calculadora');
    fixture.detectChanges();

    const historial = api.expectOne('/api/calculos');
    expect(historial.request.headers.get('Authorization')).toBe('Bearer sesion-de-prueba');
    historial.flush({ success: true, data: [{ _id: 'turno-1', nombrePredio: 'Parcela Norte' }] });
    api.expectOne(req => req.url.startsWith('https://api.open-meteo.com/')).flush({});
    await fixture.whenStable();
    expect(router.url).toBe('/dashboard');

    const pagina = fixture.nativeElement as HTMLElement;
    pagina.querySelector<HTMLButtonElement>('.metric-detail')!.click();
    await fixture.whenStable();
    const detalle = pagina.querySelector('dialog')!;
    expect(detalle.querySelector('h2')?.textContent).toContain('Duración estimada');
    expect(detalle.textContent).toContain('Por cuartel');
    detalle.dispatchEvent(new Event('cancel', { cancelable: true }));
    await fixture.whenStable();
    expect(pagina.querySelector('dialog')).toBeNull();

    pagina.querySelector<HTMLButtonElement>('.btn-ver-turno')!.click();
    await fixture.whenStable();
    const turno = pagina.querySelector('dialog')!;
    expect(turno.textContent).toContain('Parcela Norte');
    turno.querySelector<HTMLButtonElement>('.btn-close')!.click();
    await fixture.whenStable();

    expect(pagina.querySelector('#simulador-heading')).toBeNull();
    await router.navigateByUrl('/dashboard/simulador');
    await fixture.whenStable();
    expect(pagina.querySelector('h1')?.textContent).toContain('Simulador de riego');
    const terreno = pagina.querySelector('.terraplen-body')!;
    const proporcion = () => Number(terreno.getAttribute('width')) / Number(terreno.getAttribute('height'));
    expect(proporcion()).toBeCloseTo(0.5);
    expect(pagina.querySelector('.canaleta-distancia')?.textContent).toContain('25 m');
    const acciones = pagina.querySelectorAll<HTMLButtonElement>('.comparison button');
    acciones[0].click();
    await fixture.whenStable();
    const ancho = pagina.querySelector<HTMLInputElement>('#inspector-anchoM')!;
    ancho.value = '200';
    ancho.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    expect(proporcion()).toBeCloseTo(1);
    expect(pagina.querySelector('.canaleta-distancia')?.textContent).toContain('50 m');
    acciones[1].click();
    await fixture.whenStable();
    const filaVolumen = pagina.querySelectorAll<HTMLTableRowElement>('.comparison tbody tr')[1];
    expect(filaVolumen.cells[1].textContent?.trim()).toBe('1,040');
    expect(filaVolumen.cells[2].textContent?.trim()).toBe('2,080');
    expect(filaVolumen.cells[3].textContent?.trim()).toBe('+1,040');

    pagina.querySelector<HTMLButtonElement>('.btn-save')!.click();
    const guardado = api.expectOne({ method: 'POST', url: '/api/calculos' });
    expect(guardado.request.body.usuarioId).toBe(id);
    expect(guardado.request.body.liquidacionTurno.volumenM3).toBeGreaterThan(0);
    guardado.flush({ success: true, data: {} });
    api.expectOne({ method: 'GET', url: '/api/calculos' }).flush({ success: true, data: [] });

    const plano = pagina.querySelector('.cad-card-container')!;
    expect(plano.querySelector('.plano-resumen')?.textContent).toContain('3 de 3');
    plano.querySelector<HTMLButtonElement>('[aria-label="Cerrar compuerta 1"]')!.click();
    await fixture.whenStable();
    expect(plano.querySelector('.plano-resumen')?.textContent).toContain('2 de 3');
    expect(pagina.querySelector('.kpi-card:nth-child(2) .value')?.textContent).toContain('188');
    expect(plano.querySelector('.compuerta-wrapper.seleccionada')).not.toBeNull();
    const svg = plano.querySelector('svg.cad-svg')!;
    plano.querySelector<HTMLButtonElement>('[aria-label="Acercar plano"]')!.click();
    await fixture.whenStable();
    expect(svg.getAttribute('viewBox')).not.toBe('0 0 1100 680');
    plano.querySelector<HTMLButtonElement>('[aria-label="Restablecer zoom"]')!.click();
    await fixture.whenStable();
    expect(svg.getAttribute('viewBox')).toBe('0 0 1100 680');
    const medir = (etiqueta: string) => Array.from(plano.querySelectorAll<HTMLButtonElement>('button'))
      .find(boton => boton.textContent?.trim() === etiqueta)!;
    medir('Medir distancia').click();
    await fixture.whenStable();
    medir('Medir diagonal').click();
    await fixture.whenStable();
    expect(plano.querySelector('.medicion-estado dd')?.textContent?.trim()).toContain('282.84 m');
    expect(plano.querySelector('.trazo-medicion')).not.toBeNull();
    medir('Limpiar medición').click();
    await fixture.whenStable();
    expect(plano.querySelector('.trazo-medicion')).toBeNull();
    medir('Cuarteles').click();
    await fixture.whenStable();
    expect(plano.querySelector('.cuarteles-group')).toBeNull();
    api.verify();
  });
});
