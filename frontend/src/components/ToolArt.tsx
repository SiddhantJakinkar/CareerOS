export function ToolArt({ index, className = '' }: { index: number; className?: string }) {
  return <span className={'tool-art ' + className} aria-hidden style={{ backgroundPosition: (index % 3 * 50) + '% ' + Math.floor(index / 3) * 100 + '%' }} />;
}
