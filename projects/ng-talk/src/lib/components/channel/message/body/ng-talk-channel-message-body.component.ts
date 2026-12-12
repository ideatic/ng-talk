import { Component, inject, Input } from '@angular/core';
import type Autolinker from 'autolinker';
import type { ChatMessage } from '../../../../models/chat-message';
import { ChatMessageType } from '../../../../models/chat-message';
import { FnPipe } from '../../../../pipes/fn.pipe';
import { AutoLinkerService } from '../../../../service/autolinker.service';
import { NgTalkChannelComponent } from '../../ng-talk-channel.component';
import { NgTalkChannelMessageWritingComponent } from './ng-talk-channel-message-writing.component';

@Component({
  selector: 'ng-talk-channel-message-body',
  imports: [FnPipe, NgTalkChannelMessageWritingComponent],
  template: `
    @switch (message.type) {
      @case (MessageType.Text) {
        <div class="text-message" [innerHTML]="message | fn: transformContent"></div>
      }
      @case (MessageType.Image) {
        <img loading="lazy" style="margin-bottom: 8px" [src]="message.content" />
      }
      @case (MessageType.Gif) {
        <img loading="lazy" style="margin-bottom: 8px" [src]="message.content" />
      }
      @case (MessageType.Writing) {
        <ng-talk-channel-message-writing />
      }
    }
  `,
  styleUrl: 'ng-talk-channel-message-body.component.less'
})
export class NgTalkChannelMessageBodyComponent {
  // Deps
  private readonly _chat = inject(NgTalkChannelComponent);
  private readonly _autoLinker = inject(AutoLinkerService);

  // Bindings
  @Input() public message: ChatMessage;

  // Import types and enums
  protected readonly MessageType = ChatMessageType;

  protected transformContent(message: ChatMessage): string {
    // El texto del mensaje es texto plano: se escapa antes de añadir los enlaces, para que nadie pueda insertar HTML (imágenes remotas, enlaces disfrazados)
    let content = String(message.content ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
    if (this._chat.settings().autoLinks) {
      if (typeof this._chat.settings().autoLinks === 'object') {
        content = (this._chat.settings().autoLinks as Autolinker).link(content);
      } else {
        content = this._autoLinker.link(content);
      }
    }

    return content;
  }
}
