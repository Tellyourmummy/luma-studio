'use client';
import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/** Markdown léger (résumés écrits par Claude) ; liens internes en navigation du studio. */
export function Md({ text }: { text: string }) {
  return (
    <div className="md">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
        a: ({ href = '', children }) => href.startsWith('/') && !href.startsWith('//')
          ? <Link href={href}>{children}</Link>
          : <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
      }}>{text}</ReactMarkdown>
    </div>
  );
}
