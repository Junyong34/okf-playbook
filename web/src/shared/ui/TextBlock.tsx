import { CodeBlock } from '@astryxdesign/core/CodeBlock';

type TextBlockProps = {
  title: string;
  code: string;
  language?: 'markdown' | 'json' | 'plaintext';
  maxHeight?: number;
};

export function TextBlock({ title, code, language = 'markdown', maxHeight = 440 }: TextBlockProps) {
  return (
    <CodeBlock
      title={title}
      code={code || ' '}
      language={language}
      hasLanguageLabel={false}
      isWrapped
      width="100%"
      maxHeight={maxHeight}
      size="sm"
      isCollapsible
      collapsibleThreshold={12}
    />
  );
}
