import { accents, hasEntry, lines, type ResumeContent, type EntrySection } from '@/lib/resumeDraft';
import type { CSSProperties } from 'react';

function BulletList({ value }: { value: string }) {
  const items = lines(value);
  if (!items.length) return null;
  return <ul>{items.map((item, i) => <li key={i}>{item.replace(/^[-•] +/, '')}</li>)}</ul>;
}

export function ResumeSheet({ content }: { content: ResumeContent }) {
  const contact = [content.email, content.phone, content.city].filter(item => item.trim()).join('   ·   ');
  const links = lines(content.links);
  const sections: EntrySection[] = ['experience', 'projects', 'education'];
  return (
    <article className={'cv-sheet cv-' + content.template} style={{ '--cv-accent': accents[content.accent] } as CSSProperties}>
      <header>
        <div className="cv-name">{content.name}</div>
        {content.role.trim() && <div className="cv-role">{content.role}</div>}
        {contact && <div className="cv-contact">{contact}</div>}
        {!!links.length && <div className="cv-links">
          {links.map((item, i) => <span key={i}>
            {/^(https?:\/\/)[^\s]+$/i.test(item)
              ? <a href={item} target="_blank" rel="noreferrer">{item.replace(/^https?:\/\//i, '')}</a> : item}
          </span>)}
        </div>}
      </header>
      {content.summary.trim() && <section><h3>Profile</h3><p>{content.summary}</p></section>}
      {sections.map(key => {
        const entries = content[key].filter(hasEntry);
        if (!entries.length) return null;
        return <section key={key}>
          <h3>{key}</h3>
          {entries.map((entry, index) => (
            <div key={index} className="cv-entry">
              <div className="cv-entry-heading"><b>{entry.title}</b><span>{entry.dates}</span></div>
              {entry.organization.trim() && <div className="cv-organization">{entry.organization}</div>}
              <BulletList value={entry.highlights} />
            </div>
          ))}
        </section>;
      })}
      {content.skills.trim() && <section><h3>Skills</h3><p>{content.skills}</p></section>}
      {content.certifications.trim() && <section><h3>Certifications</h3><BulletList value={content.certifications} /></section>}
    </article>
  );
}
