import { IconCode, IconEye } from "./Icons";

interface Props {
  previewMode: boolean;
  hasDraft: boolean;
  onTogglePreview: () => void;
  onInsertSnippet: (snippet: string) => void;
}

const SNIPPETS = [
  { label: "H2", title: "Заголовок", snippet: "## Заголовок\n" },
  { label: "B", title: "Жирный текст", snippet: "**жирный текст**" },
  { label: "`код`", title: "Инлайн-код", snippet: "`код`" },
  { label: "```", title: "Блок кода", snippet: "```ts\n// код здесь\n```\n" },
  {
    label: "Таблица",
    title: "Вставить таблицу",
    snippet: "| Колонка 1 | Колонка 2 |\n| --- | --- |\n| Значение | Значение |\n",
  },
  { label: "Чеклист", title: "Список задач", snippet: "- [ ] Пункт 1\n- [ ] Пункт 2\n" },
];

export default function MarkdownToolbar({
  previewMode,
  hasDraft,
  onTogglePreview,
  onInsertSnippet,
}: Props) {
  return (
    <div className="md-toolbar" role="toolbar" aria-label="Форматирование Markdown">
      <div className="md-toolbar-snippets">
        <span className="md-toolbar-badge">
          <IconCode size={12} />
          <span>Markdown</span>
        </span>
        {SNIPPETS.map((item) => (
          <button
            key={item.label}
            type="button"
            className="md-snippet-btn"
            title={item.title}
            disabled={previewMode}
            onClick={() => onInsertSnippet(item.snippet)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <button
        type="button"
        className={`md-preview-toggle ${previewMode ? "is-active" : ""}`}
        onClick={onTogglePreview}
        disabled={!hasDraft && !previewMode}
        aria-pressed={previewMode}
      >
        <IconEye size={13} />
        <span>{previewMode ? "Редактор" : "Превью"}</span>
      </button>
    </div>
  );
}
