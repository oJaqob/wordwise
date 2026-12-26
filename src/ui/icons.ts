/**
 * Fluent UI System Icons (MIT, github.com/microsoft/fluentui-system-icons), the set Office itself uses.
 * Only the icons named here are bundled.
 */
import add from "@fluentui/svg-icons/icons/add_20_regular.svg?raw";
import exportIcon from "@fluentui/svg-icons/icons/arrow_export_20_regular.svg?raw";
import importIcon from "@fluentui/svg-icons/icons/arrow_import_20_regular.svg?raw";
import arrow from "@fluentui/svg-icons/icons/arrow_right_20_regular.svg?raw";
import bookLetter from "@fluentui/svg-icons/icons/book_letter_20_regular.svg?raw";
import done from "@fluentui/svg-icons/icons/checkmark_circle_48_regular.svg?raw";
import checkmark from "@fluentui/svg-icons/icons/checkmark_20_regular.svg?raw";
import chevron from "@fluentui/svg-icons/icons/chevron_down_20_regular.svg?raw";
import clock from "@fluentui/svg-icons/icons/clock_20_regular.svg?raw";
import comment from "@fluentui/svg-icons/icons/comment_text_20_regular.svg?raw";
import trash from "@fluentui/svg-icons/icons/delete_20_regular.svg?raw";
import dismiss from "@fluentui/svg-icons/icons/dismiss_20_regular.svg?raw";
import footer from "@fluentui/svg-icons/icons/document_footer_20_regular.svg?raw";
import header from "@fluentui/svg-icons/icons/document_header_20_regular.svg?raw";
import table from "@fluentui/svg-icons/icons/document_table_20_regular.svg?raw";
import desktop from "@fluentui/svg-icons/icons/desktop_20_regular.svg?raw";
import eyeOff from "@fluentui/svg-icons/icons/eye_off_20_regular.svg?raw";
import history from "@fluentui/svg-icons/icons/history_48_regular.svg?raw";
import image from "@fluentui/svg-icons/icons/image_20_regular.svg?raw";
import info from "@fluentui/svg-icons/icons/info_20_regular.svg?raw";
import lightbulb from "@fluentui/svg-icons/icons/lightbulb_20_regular.svg?raw";
import dash from "@fluentui/svg-icons/icons/line_horizontal_1_dash_dot_dash_20_regular.svg?raw";
import lock from "@fluentui/svg-icons/icons/lock_closed_20_regular.svg?raw";
import note from "@fluentui/svg-icons/icons/note_20_regular.svg?raw";
import noteEdit from "@fluentui/svg-icons/icons/note_edit_20_regular.svg?raw";
import documentSearch from "@fluentui/svg-icons/icons/document_search_20_regular.svg?raw";
import settings from "@fluentui/svg-icons/icons/settings_20_regular.svg?raw";
import moon from "@fluentui/svg-icons/icons/weather_moon_20_regular.svg?raw";
import sun from "@fluentui/svg-icons/icons/weather_sunny_20_regular.svg?raw";
import spacebar from "@fluentui/svg-icons/icons/spacebar_20_regular.svg?raw";
import table2 from "@fluentui/svg-icons/icons/table_simple_20_regular.svg?raw";
import bullets from "@fluentui/svg-icons/icons/text_bullet_list_ltr_20_regular.svg?raw";
import uppercase from "@fluentui/svg-icons/icons/text_case_uppercase_20_regular.svg?raw";
import changeCase from "@fluentui/svg-icons/icons/text_change_case_20_regular.svg?raw";
import continuous from "@fluentui/svg-icons/icons/text_continuous_20_regular.svg?raw";
import editStyle from "@fluentui/svg-icons/icons/text_edit_style_20_regular.svg?raw";
import grammarError from "@fluentui/svg-icons/icons/text_grammar_error_20_regular.svg?raw";
import grammar from "@fluentui/svg-icons/icons/text_grammar_checkmark_20_regular.svg?raw";
import heading from "@fluentui/svg-icons/icons/text_header_1_20_regular.svg?raw";
import italic from "@fluentui/svg-icons/icons/text_italic_20_regular.svg?raw";
import period from "@fluentui/svg-icons/icons/text_period_asterisk_20_regular.svg?raw";
import proofing from "@fluentui/svg-icons/icons/text_proofing_tools_20_regular.svg?raw";
import quote from "@fluentui/svg-icons/icons/text_quote_20_regular.svg?raw";
import textbox from "@fluentui/svg-icons/icons/textbox_20_regular.svg?raw";
import warning from "@fluentui/svg-icons/icons/warning_20_regular.svg?raw";
import historySmall from "@fluentui/svg-icons/icons/history_20_regular.svg?raw";

const ICONS = {
  add, export: exportIcon, import: importIcon, arrow, bookLetter, done, checkmark, chevron, clock, comment, trash, dismiss,
  footer, header, table, eyeOff, history, historySmall, image, info, lightbulb, dash, lock, note, noteEdit, documentSearch,
  desktop, moon, sun, settings, spacebar, table2, bullets, uppercase, changeCase, continuous, editStyle, grammar, grammarError, heading, italic,
  period, proofing, quote, textbox, warning,
};
export type IconName = keyof typeof ICONS;

/** The icon as markup, coloured by the text around it and hidden from screen readers. */
export const icon = (name: IconName) => ICONS[name].replace("<svg ", '<svg aria-hidden="true" focusable="false" fill="currentColor" class="icon" ');

/** Fills every `data-icon` placeholder under `root`, so templates can name their icons. */
export function hydrateIcons(root: ParentNode) {
  root.querySelectorAll<HTMLElement>("[data-icon]").forEach((el) => {
    el.innerHTML = icon(el.dataset.icon as IconName);
    el.removeAttribute("data-icon");
  });
}
