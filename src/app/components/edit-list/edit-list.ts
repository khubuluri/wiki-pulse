import { DatePipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { LANGUAGES } from '../../models/language';
import { WikiEdit } from '../../models/wiki-edit';

@Component({
  imports: [DatePipe],
  selector: 'app-edit-list',
  styleUrl: './edit-list.scss',
  templateUrl: './edit-list.html',
})
export class EditList {
  readonly edits = input.required<readonly WikiEdit[]>();
  protected readonly languages = LANGUAGES;
}
