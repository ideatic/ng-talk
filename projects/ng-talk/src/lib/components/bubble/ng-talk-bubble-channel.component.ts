import type { CdkDragEnd, CdkDragMove } from '@angular/cdk/drag-drop';
import { CdkDrag } from '@angular/cdk/drag-drop';
import { OverlayContainer } from '@angular/cdk/overlay';
import { DecimalPipe } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  forwardRef,
  inject,
  InjectionToken,
  Input,
  model,
  signal,
  untracked,
  viewChild,
  type WritableSignal
} from '@angular/core';
import type { ChatAdapter } from '../../models/chat-adapter';
import type { ChatChannel } from '../../models/chat-channel';
import type { ChatUser } from '../../models/chat-user';
import type { BubbleChannelRef } from '../../service/bubble-channel-ref';
import { NgTalkChannelComponent } from '../channel/ng-talk-channel.component';
import type { NgTalkSettings } from '../ng-talk-settings';

/**
 * Configuración para inicializar NgTalkBubbleChannelComponent mediante inyección de dependencias
 */
export interface BubbleChannelConfig {
  channel: ChatChannel;
  adapter: ChatAdapter;
  user: ChatUser;
  settings?: NgTalkSettings;
  selfRef?: WritableSignal<BubbleChannelRef>;
}

/**
 * Token de inyección para configurar el componente bubble programáticamente
 */
export const BUBBLE_CHANNEL_CONFIG = new InjectionToken<BubbleChannelConfig>(
  'BUBBLE_CHANNEL_CONFIG'
);

@Component({
  selector: 'channel-bubble',
  host: {
    '(window:resize)': 'onResized()',
    '(window:deviceorientation)': 'onResized()',
    '(window:scroll)': 'onResized()'
  },

  // https://dev.to/loukaskotas/the-power-of-forwardref-to-fix-circular-dependencies-in-angular-337k
  imports: [forwardRef(() => NgTalkChannelComponent), DecimalPipe, CdkDrag],
  template: `
    <div
      #bubble
      class="bubble"
      cdkDrag
      [title]="channel.name"
      [style.background-image]="
        'url( ' + (channel.icon || channelSettings.defaultChannelIcon) + ')'
      "
      [class]="bubbleClass()"
      [cdkDragBoundary]="dragBoundarySelector"
      (click)="toggleChannel()"
      (cdkDragStarted)="onDragStart()"
      (cdkDragMoved)="onDragMoved($event)"
      (cdkDragEnded)="onDragEnded($event)"
    >
      @if (!channelVisible() && channel.unread() > 0) {
        <div class="unread-badge">{{ channel.unread() | number }}</div>
      }
    </div>

    @defer (on idle) {
      <ng-talk-channel
        [class]="channelClass()"
        [style]="channelStyle"
        [channel]="channel"
        [user]="user()"
        [adapter]="adapter()"
        [settings]="channelSettings"
        [disableRendering]="!channelVisible()"
        (deleted)="onChatDeleted()"
      />
    }

    @if (dragPosition()) {
      <div
        #closeButton
        class="close-bubble"
        [class.active]="isOverCloseBtn()"
        [class]="closeBtnAnimationClass()"
      >
        &times;
      </div>
    }
  `,
  styleUrl: `ng-talk-bubble-channel.component.less`
})
export class NgTalkBubbleChannelComponent {
  // Deps
  private readonly _host = inject(ElementRef<HTMLElement>);
  private readonly _destroyRef = inject(DestroyRef);
  private readonly _overlayContainer = inject(OverlayContainer);

  // Bindings
  @Input() public dragBoundarySelector = 'body';
  @Input() public channel: ChatChannel;
  public readonly adapter = model<ChatAdapter>();
  @Input() public channelSettings: NgTalkSettings;
  public readonly user = model<ChatUser>();
  public readonly selfRef = model<BubbleChannelRef>();

  // State
  private readonly _bubbleElement = viewChild.required('bubble', {
    read: ElementRef<HTMLElement>
  });
  private readonly _ngTalkChannel = viewChild(NgTalkChannelComponent);
  private readonly _closeButton = viewChild('closeButton', {
    read: ElementRef<HTMLElement>
  });

  protected readonly bubbleClass = signal('');

  protected readonly channelVisible = signal(false);
  protected readonly channelClass = signal('bounceIn');
  protected channelStyle: Record<string, string | number> = {
    display: 'none'
  };

  protected readonly dragPosition = signal<{ x: number; y: number }>(null);

  protected readonly isOverCloseBtn = computed(() => {
    if (this.dragPosition() && this._closeButton()) {
      return this._isOver(
        this.dragPosition().x,
        this.dragPosition().y,
        this._closeButton().nativeElement,
        20
      );
    } else {
      return false;
    }
  });
  protected readonly closeBtnAnimationClass = signal('');

  // Controla el listener de click en el documento mientras el canal está abierto
  private _documentClickAbort: AbortController | null = null;

  constructor() {
    this._destroyRef.onDestroy(() => this._removeDocumentClickListener());

    // Configuración por inyección
    const config = inject(BUBBLE_CHANNEL_CONFIG, { optional: true });
    if (config) {
      this.channel = config.channel;
      this.adapter.set(config.adapter);
      this.user.set(config.user);
      if (config.settings) {
        this.channelSettings = config.settings;
      }
      if (config.selfRef) {
        effect(() => {
          const selfRef = config.selfRef();
          untracked(() => this.selfRef.set(selfRef));
        });
      }
    }
  }

  /* Dragging */

  protected onDragStart() {
    if (this.channelVisible()) {
      this.close();
    }
  }

  protected onDragMoved(event: CdkDragMove) {
    this.dragPosition.set(event.pointerPosition);
  }

  private _isOver(x: number, y: number, element: HTMLElement, margin = 0) {
    if (
      x > element.offsetLeft - margin &&
      x < element.offsetLeft + element.offsetWidth + margin
    ) {
      if (
        y > element.offsetTop - margin &&
        y < element.offsetTop + element.offsetHeight + margin
      ) {
        return true;
      }
    }
    return false;
  }

  protected onDragEnded(event: CdkDragEnd) {
    if (this.isOverCloseBtn()) {
      // Close chat
      this.closeBtnAnimationClass.set('bounceOut');
      this.bubbleClass.set('fadeOut');

      setTimeout(() => this.selfRef().destroy(), 250);

      return;
    }

    this.closeBtnAnimationClass.set('bounceOut');

    setTimeout(() => {
      this.dragPosition.set(null);
      event.source.reset();
      this.closeBtnAnimationClass.set(null);
    }, 250);

    this.close();
    this._restoreBubblePosition();
  }

  private _restoreBubblePosition() {
    const containerWidth = this._container.clientWidth;

    const bubbleStyles = this._bubbleElement().nativeElement.style;

    let x;
    if (this.dragPosition()?.x > containerWidth / 2) {
      // Move to the right
      x = containerWidth - this._bubbleElement().nativeElement.offsetWidth;
    } else {
      // Move to the left
      x = 0;
    }

    bubbleStyles.transform = '';
    bubbleStyles.top = `${this.dragPosition() ? this.dragPosition().y : 35}px`;
    bubbleStyles.left = `${x}px`;
  }

  /* Visibility */

  protected toggleChannel() {
    if (this.dragPosition()) {
      return;
    }

    if (this.channelVisible()) {
      this.close();

      // Restore bubble position
      this._restoreBubblePosition();
    } else {
      this.open();
    }
  }

  private get _container(): HTMLElement {
    return (
      document.querySelector(this.dragBoundarySelector) ||
      document.documentElement
    );
  }

  public open() {
    if (this.channelVisible()) {
      return;
    }

    const containerWidth = this._container.clientWidth;

    const bubbleSize = this._bubbleElement().nativeElement.offsetWidth;

    // Position channel
    const channelX = Math.max(containerWidth / 2 - 400 / 2, 0);

    this.channelClass.set('bounceIn');
    this.channelStyle = {
      left: `${channelX}px`,
      display: undefined
    };

    // Position bubble and channel
    const bubbleStyles = this._bubbleElement().nativeElement.style;
    bubbleStyles.transform = '';

    if (containerWidth < 400 + 25 + bubbleSize) {
      bubbleStyles.top = '0px'; // Math.max(150 - bubbleWidth - 10, 0) + 'px';
      this.channelStyle['top'] = `${bubbleSize + 10}px`;
    } else {
      this.channelStyle['top'] = '150px';
      bubbleStyles.top = '150px';
      bubbleStyles.left = `${Math.max(channelX - bubbleSize - 25, 0)}px`;
    }

    // Fix height
    this.onResized();

    this.channelVisible.set(true);

    // Se espera un instante para que el click que abrió el canal no lo cierre
    setTimeout(() => {
      // Si se cerró o destruyó antes de que venza el retardo, no se registra el listener
      if (!this.channelVisible() || this._destroyRef.destroyed) {
        return;
      }

      this._ngTalkChannel()?.scrollToBottom();

      this._removeDocumentClickListener();
      this._documentClickAbort = new AbortController();
      document.addEventListener('click', event => this.onDocumentClick(event), { signal: this._documentClickAbort.signal });
    }, 10);
  }

  protected onChatDeleted() {
    this.close();
    setTimeout(() => this.selfRef().destroy(), 250);
  }

  protected onResized() {
    const containerHeight = this._container.clientHeight;
    const bubbleSize = this._bubbleElement().nativeElement.offsetWidth;

    // Fix channel height
    if (containerHeight < 600) {
      this.channelStyle['height'] =
        `${Math.min(Math.max(200, containerHeight - bubbleSize - 10), 400)}px`;
    } else {
      delete this.channelStyle['height'];
    }
  }

  protected close() {
    if (this.channelVisible()) {
      this.channelClass.set('bounceOut');

      setTimeout(() => {
        this.channelVisible.set(false);
        this.channelStyle = { display: 'none' };
      }, 300);
    }

    this._removeDocumentClickListener();
  }

  private _removeDocumentClickListener() {
    this._documentClickAbort?.abort();
    this._documentClickAbort = null;
  }

  public onDocumentClick($event) {
    if (!this.channelVisible()) {
      return;
    }

    const insideClick =
      ($event && this._host?.nativeElement.contains($event.target)) ||
      // Click en un menú
      this._overlayContainer.getContainerElement()?.contains($event.target);

    if (!insideClick) {
      this.close();

      // Restore bubble position
      this._restoreBubblePosition();
    }
  }
}
