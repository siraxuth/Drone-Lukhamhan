import { FlightIllustration } from '@/components/FlightIllustration';
import { StartLinks } from '@/components/docs/StartLinks';
import { source } from '@/lib/source';
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from 'fumadocs-ui/layouts/docs/page';
import { getMDXComponents } from '@/components/docs/mdx';
import { notFound } from 'next/navigation';
import { getBreadcrumbItems } from 'fumadocs-core/breadcrumb';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { JsonLd } from '@/components/JsonLd';
import { lessonSchema } from '@/lib/schema';
import { latestRelease } from '@/lib/changelog';
import { ogImageUrl } from '@/lib/og';
import type { Metadata } from 'next';

export default async function Page(props: { params: Promise<{ slug?: string[] }> }) {
  const { slug } = await props.params;
  const page = source.getPage(slug);
  if (!page) notFound();
  const MDX = page.data.body;
  const track = slug?.[0] === 'dronelightshow' ? 'lightshow' : 'mission';
  const openingTrack = page.url === '/docs' || page.url === '/docs/dronelightshow' ? track : null;
  // หน้าแรก › บทเรียน › (หมวด) › หน้านี้
  const trail = getBreadcrumbItems(page.url, source.getPageTree(), { includePage: true, includeRoot: false })
    .map((c, i, a) => ({ label: String(c.name), href: i === a.length - 1 ? undefined : c.url }));
  return (
    <DocsPage data-docs-track={track} toc={page.data.toc} breadcrumb={{ enabled: false }}>
      <JsonLd data={lessonSchema({ path: page.url, title: page.data.title, description: page.data.description, modified: latestRelease()?.date })} />
      <Breadcrumbs wrap={false} items={[{ label: 'บทเรียน', href: '/docs' }, ...(page.url === '/docs' ? [] : trail)]} />
      {openingTrack ? (
        <div data-flight-track={openingTrack} className="flight-track docs-opening grid min-w-0 items-center gap-2 squircle-3xl border border-line p-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)] sm:px-6">
          <div className="min-w-0">
            <DocsTitle className="font-display text-3xl font-extrabold leading-tight sm:text-4xl">{page.data.title}</DocsTitle>
            <DocsDescription className="mb-0 mt-2 text-base leading-relaxed">{page.data.description}</DocsDescription>
          </div>
          <div className="flight-track-art w-full max-w-36 sm:max-w-none"><FlightIllustration kind={openingTrack} /></div>
        </div>
      ) : (
        <>
          <DocsTitle>{page.data.title}</DocsTitle>
          <DocsDescription>{page.data.description}</DocsDescription>
        </>
      )}
      {openingTrack === 'mission' && <StartLinks />}
      <DocsBody>
        <MDX components={getMDXComponents()} />
      </DocsBody>
    </DocsPage>
  );
}

export function generateStaticParams() {
  // Prerendering every manual page added ~270 MB to the desktop installer; the app renders them on demand.
  return process.env.DRONE_STUDIO_DESKTOP_BUILD ? [] : source.generateParams();
}

export async function generateMetadata(props: { params: Promise<{ slug?: string[] }> }): Promise<Metadata> {
  const { slug } = await props.params;
  const page = source.getPage(slug);
  if (!page) notFound();
  const title = page.data.title;
  const description = page.data.description ?? undefined;
  const image = ogImageUrl(title, description ?? title);
  return {
    title,
    description,
    alternates: { canonical: page.url },
    openGraph: { type: 'article', title, description, url: page.url, locale: 'th_TH', publishedTime: latestRelease()?.date, images: [{ url: image, width: 1200, height: 628, alt: title }] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}
