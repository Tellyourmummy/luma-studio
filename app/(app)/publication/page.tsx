import { Bar } from '@/components/ui';

export default function Publication() {
  return (
    <>
      <Bar crumb="Diffuser" title="Publication" />
      <main className="content">
        <section className="panel">
          <div className="ptitle"><h2>Planification automatique avec Buffer</h2><span className="st proposition">Étude</span></div>
          <div className="pbody" style={{ display: 'grid', gap: 12, maxWidth: 760 }}>
            <p style={{ margin: 0 }}>Buffer propose un connecteur officiel pour Claude qui sait programmer les contenus Instagram, TikTok et Pinterest, puis remonter leurs statistiques. Branchement prévu en trois phases : brouillons images aux dates de la stratégie, publication automatique et vidéos, puis statistiques vers la stratégie suivante.</p>
          </div>
        </section>
      </main>
    </>
  );
}
