import Markdown, { defaultUrlTransform } from 'react-markdown'
import remarkGfm from 'remark-gfm'

interface Props {
  text: string
  /** Folder of the file inside knowledge/, e.g. "workspaces/ia/topics/rag/". */
  baseDir: string
}

/**
 * Reading view of a Markdown study file. Relative image paths are resolved
 * from the file's own folder and served by the local backend.
 */
export function MarkdownView({ text, baseDir }: Props) {
  return (
    <div className="md">
      <Markdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url, key) => {
          const safe = defaultUrlTransform(url)
          if (key !== 'src' || !safe || /^[a-z][a-z0-9+.-]*:/i.test(safe) || safe.startsWith('//')) return safe
          // "/assets/x.png" is relative to knowledge/, anything else to the file's folder.
          const path = safe.startsWith('/') ? safe : new URL(safe, `http://k/${baseDir}`).pathname
          return `/api/images${path.startsWith('/') ? path : `/${path}`}`
        }}
        components={{
          a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
          table: ({ node: _node, ...props }) => (
            <div className="md-table">
              <table {...props} />
            </div>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  )
}
