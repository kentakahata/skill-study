import { useState, type ReactNode } from 'react'
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import {
  Bold,
  Check,
  Code,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  SquareCode,
  Strikethrough,
  X,
} from 'lucide-react'

interface Props {
  /** Markdown read from notes.md when the editor opens. */
  initial: string
  onChange: (markdown: string) => void
}

/** Visual editor for personal notes; it reads and writes Markdown. */
export function NotesEditor({ initial, onChange }: Props) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        underline: false, // Markdown has no underline
        link: { openOnClick: false, autolink: true, HTMLAttributes: { target: '_blank', rel: 'noreferrer' } },
      }),
      Markdown,
    ],
    content: initial,
    contentType: 'markdown',
    onUpdate: ({ editor }) => onChange(editor.getMarkdown()),
    editorProps: { attributes: { class: 'md notes-editor' } },
  })

  const empty = useEditorState({ editor, selector: (ctx) => ctx.editor?.isEmpty ?? true })

  if (!editor) return null
  return (
    <div className="flex flex-col">
      <Toolbar editor={editor} />
      <div className="relative">
        {empty && (
          <p className="pointer-events-none absolute top-3 left-3.5 text-sm text-slate-400">
            Escreva suas anotações sobre este tópico…
          </p>
        )}
        <EditorContent editor={editor} />
      </div>
    </div>
  )
}

function Toolbar({ editor }: { editor: Editor }) {
  const [linking, setLinking] = useState<string | null>(null)
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      strike: e.isActive('strike'),
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      quote: e.isActive('blockquote'),
      code: e.isActive('code'),
      codeBlock: e.isActive('codeBlock'),
      link: e.isActive('link'),
    }),
  })
  const run = () => editor.chain().focus()

  const applyLink = () => {
    const url = linking?.trim()
    if (url) run().extendMarkRange('link').setLink({ href: url }).run()
    else run().extendMarkRange('link').unsetLink().run()
    setLinking(null)
  }

  if (linking !== null) {
    return (
      <div className="sticky top-0 z-10 -mx-1 mb-2 flex items-center gap-1 rounded-lg border border-violet-200 bg-white p-1">
        <input
          autoFocus
          value={linking}
          placeholder="https://…"
          onChange={(e) => setLinking(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') applyLink()
            if (e.key === 'Escape') setLinking(null)
          }}
          className="flex-1 px-2 text-sm outline-none"
        />
        <Btn title="Aplicar link" onClick={applyLink}>
          <Check size={15} />
        </Btn>
        <Btn title="Cancelar" onClick={() => setLinking(null)}>
          <X size={15} />
        </Btn>
      </div>
    )
  }

  return (
    <div className="sticky top-0 z-10 -mx-1 mb-2 flex flex-wrap gap-0.5 rounded-lg border border-slate-200 bg-white/95 p-1 backdrop-blur">
      <Btn title="Negrito (Ctrl+B)" on={active.bold} onClick={() => run().toggleBold().run()}>
        <Bold size={15} />
      </Btn>
      <Btn title="Itálico (Ctrl+I)" on={active.italic} onClick={() => run().toggleItalic().run()}>
        <Italic size={15} />
      </Btn>
      <Btn title="Tachado" on={active.strike} onClick={() => run().toggleStrike().run()}>
        <Strikethrough size={15} />
      </Btn>
      <Btn title="Título" on={active.h2} onClick={() => run().toggleHeading({ level: 2 }).run()}>
        <Heading2 size={15} />
      </Btn>
      <Btn title="Subtítulo" on={active.h3} onClick={() => run().toggleHeading({ level: 3 }).run()}>
        <Heading3 size={15} />
      </Btn>
      <Btn title="Lista" on={active.bullet} onClick={() => run().toggleBulletList().run()}>
        <List size={15} />
      </Btn>
      <Btn title="Lista numerada" on={active.ordered} onClick={() => run().toggleOrderedList().run()}>
        <ListOrdered size={15} />
      </Btn>
      <Btn title="Citação" on={active.quote} onClick={() => run().toggleBlockquote().run()}>
        <Quote size={15} />
      </Btn>
      <Btn title="Código no texto" on={active.code} onClick={() => run().toggleCode().run()}>
        <Code size={15} />
      </Btn>
      <Btn title="Bloco de código" on={active.codeBlock} onClick={() => run().toggleCodeBlock().run()}>
        <SquareCode size={15} />
      </Btn>
      <Btn
        title="Link"
        on={active.link}
        onClick={() => setLinking((editor.getAttributes('link').href as string | undefined) ?? '')}
      >
        <Link2 size={15} />
      </Btn>
    </div>
  )
}

function Btn({ children, title, on, onClick }: { children: ReactNode; title: string; on?: boolean; onClick: () => void }) {
  return (
    <button
      title={title}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`rounded-md p-1.5 transition ${
        on ? 'bg-violet-100 text-violet-700' : 'text-slate-500 hover:bg-violet-50 hover:text-violet-600'
      }`}
    >
      {children}
    </button>
  )
}
