import { notFound } from 'next/navigation';
import Layout from '@/app/components/Layout';
import { getModuleData } from '@/lib/modules';
import Link from 'next/link';
import MarkdownContent from '@/app/components/media/MarkdownContent';
import ModuleNav from '@/app/components/ModuleNav';
import ModuleImage from './ModuleImage';
import styles from './page.module.css';
import { Metadata } from 'next';

export async function generateMetadata({ params }: {params: Promise<{ id: string }>}): Promise<Metadata> {
  const id = (await params).id;
  const moduleData = await getModuleData(id);
  
  if (!moduleData) {
    return {
      title: 'Not Found',
      description: 'The module you are looking for does not exist.'
    };
  }

  return {
    title: `${moduleData.title} | Bread Modular Original`,
    description: moduleData.description,
    alternates: { canonical: `/original/modules/${id}` },
    openGraph: {
      title: moduleData.title,
      description: moduleData.description,
      type: 'article',
      url: `/original/modules/${id}`,
      images: [
        {
          url: moduleData.image,
          alt: moduleData.title,
        }
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: moduleData.title,
      description: moduleData.description,
      images: [moduleData.image],
    },
  };
}

export default async function ModulePage({ params }: {params: Promise<{ id: string }>}) {
  
  const id = (await params).id;
  const [moduleData] = await Promise.all([
    getModuleData(id),
  ]);

  
  if (!moduleData) {
    notFound();
  }

  return (
    <Layout>
      <ModuleNav currentModuleId={id} />
      <div className={styles.content}>
        <div className={styles.infoSection}>
          <h1>{moduleData.title}</h1>
          <p className={styles.description}>{moduleData.description}</p>

          <div className={styles.buildSection}>
            <Link href="/docs/getting-started/build-it-yourself" className={styles.buildButton}>
              BUILD IT YOURSELF
            </Link>
            <p className={styles.eurorackGuide}>
              Building our newer Eurorack modules? Follow the{' '}
              <Link href="/blog/diy-assembly-guide">Eurorack DIY assembly guide →</Link>
            </p>
          </div>
        </div>
        <ModuleImage
          src={moduleData.image}
          alt={moduleData.title}
        />
      </div>

      <div className={styles.markdownWrapper}>
        <MarkdownContent 
          content={moduleData.contentHtml} 
          inputs={moduleData.inputs}
          outputs={moduleData.outputs}
        />
      </div>
    </Layout>
  );
} 