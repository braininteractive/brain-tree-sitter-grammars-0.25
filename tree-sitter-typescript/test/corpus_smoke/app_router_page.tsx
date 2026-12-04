import { Suspense, lazy } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

type Params = Promise<{ slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

interface Post {
  slug: string;
  title: string;
  body: string;
  tags: string[];
  publishedAt: string;
}

const Comments = lazy(() => import('./comments'));

async function getPost(slug: string): Promise<Post | null> {
  const res = await fetch(`https://example.com/api/posts/${slug}`, { next: { revalidate: 60 } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to load post ${slug}`);
  return (await res.json()) satisfies Post;
}

export const metadata = {
  title: 'Blog',
  description: 'Articles and notes',
} satisfies Metadata;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPost(slug);
  return { title: post ? `${post.title} | Blog` : 'Not found' };
}

export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  return [{ slug: 'hello-world' }, { slug: 'typescript-5-9' }];
}

export default async function PostPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const post = await getPost(slug);
  if (!post) notFound();

  const highlight = typeof query.highlight === 'string' ? query.highlight : undefined;

  return (
    <article className="prose">
      <header>
        <h1>{post.title}</h1>
        <time dateTime={post.publishedAt}>{new Date(post.publishedAt).toDateString()}</time>
        <ul className="tags">
          {post.tags.map((tag) => (
            <li key={tag}>
              <Link href={{ pathname: '/tags/[tag]', query: { tag } }}>#{tag}</Link>
            </li>
          ))}
        </ul>
      </header>
      <section dangerouslySetInnerHTML={{ __html: post.body }} data-highlight={highlight} />
      <Suspense fallback={<p>Loading comments…</p>}>
        <Comments slug={post.slug} />
      </Suspense>
    </article>
  );
}
