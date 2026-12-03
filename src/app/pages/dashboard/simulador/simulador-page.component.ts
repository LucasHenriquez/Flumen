import { NgTemplateOutlet } from '@angular/common';
import { Component, inject, Signal, TemplateRef } from '@angular/core';
import { ROUTER_OUTLET_DATA } from '@angular/router';

@Component({
  selector: 'app-simulador-page',
  imports: [NgTemplateOutlet],
  template: '<ng-container *ngTemplateOutlet="contenido()"></ng-container>',
  styles: [':host { display: block; min-width: 0; }'],
})
export class SimuladorPageComponent {
  readonly contenido = inject(ROUTER_OUTLET_DATA) as Signal<TemplateRef<unknown> | null>;
}
