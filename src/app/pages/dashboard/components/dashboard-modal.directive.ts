import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';

@Directive({ selector: 'dialog[appDashboardModal]' })
export class DashboardModalDirective {
  constructor() {
    const dialog = inject(ElementRef<HTMLDialogElement>).nativeElement;
    afterNextRender(() => dialog.showModal());
    inject(DestroyRef).onDestroy(() => {
      if (dialog.open) dialog.close();
    });
  }
}
