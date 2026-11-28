"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface MarkdownMessageProps {
  content: string;
}

export function MarkdownMessage({ content }: MarkdownMessageProps) {
  return (
    <div
      dir="auto"
      className="prose-chat space-y-3 break-words text-[15.5px] leading-[1.68] text-[#ECEBE4]"
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => <p className="leading-[1.68]">{children}</p>,
          strong: ({ children }) => (
            <strong className="font-semibold text-[#FAF9F5]">{children}</strong>
          ),
          em: ({ children }) => (
            <em className="italic text-[#DDDCD4]">{children}</em>
          ),
          ul: ({ children }) => (
            <ul className="list-disc space-y-1.5 ps-5 marker:text-[#9C9A92]">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal space-y-1.5 ps-5 marker:text-[#9C9A92]">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="leading-[1.65]">{children}</li>,
          h1: ({ children }) => (
            <h1 className="pt-2 font-serif text-xl font-medium text-[#FAF9F5]">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="pt-1.5 font-serif text-lg font-medium text-[#FAF9F5]">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="pt-1 text-base font-semibold text-[#FAF9F5]">
              {children}
            </h3>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-s-2 border-[#D97757]/70 ps-3.5 text-[#C5C3BA]">
              {children}
            </blockquote>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#E08A6C] underline decoration-[#D97757]/50 underline-offset-2 hover:text-[#EDA086]"
            >
              {children}
            </a>
          ),
          code: ({ className, children, ...props }) => {
            const isBlock = Boolean(className?.includes("language-"));
            if (isBlock) {
              return (
                <code
                  className={`block overflow-x-auto rounded-2xl border border-[#383733] bg-[#161615] p-3.5 font-mono text-[13px] leading-relaxed text-[#E3E2DA] ${className ?? ""}`}
                  {...props}
                >
                  {children}
                </code>
              );
            }
            return (
              <code
                className="rounded-md bg-[#2E2D2A] px-1.5 py-0.5 font-mono text-[13px] text-[#E6A28A]"
                {...props}
              >
                {children}
              </code>
            );
          },
          pre: ({ children }) => (
            <pre className="my-2 overflow-x-auto">{children}</pre>
          ),
          table: ({ children }) => (
            <div className="my-2.5 overflow-x-auto rounded-2xl border border-[#383733]">
              <table className="w-full border-collapse text-left text-sm">
                {children}
              </table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border-b border-[#383733] bg-[#262624] px-3 py-2 font-medium text-[#FAF9F5]">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-b border-[#32312E] px-3 py-2 text-[#D4D3CB]">
              {children}
            </td>
          ),
          hr: () => <hr className="my-4 border-[#353430]" />,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
