import { Directive, ElementRef, HostListener, inject } from '@angular/core';

/** A product photo that hides itself when it cannot load, uncovering the drawing under it. */
@Directive({ selector: 'img.product-photo', standalone: true })
export class PhotoDirective {
  private readonly element = inject<ElementRef<HTMLImageElement>>(ElementRef);

  @HostListener('error')
  hide(): void {
    this.element.nativeElement.hidden = true;
  }
}
