import { For, createMemo, createSignal } from 'solid-js';
import { AppIcon, KeycapIcon, type IconName } from './Icons.tsx';

export type AreaTabId = 'todas' | 'trilhas' | 'jogos' | 'criacao' | 'conta';

interface AreaModule {
  href: string;
  tab: Exclude<AreaTabId, 'todas'>;
  icon: IconName;
  fruitLetter: string;
  title: string;
  meta: string;
  description: string;
  cta: string;
}

const AREA_TABS: Array<{ id: AreaTabId; label: string; icon: IconName }> = [
  { id: 'todas', label: 'Todas as Áreas', icon: 'tree-fruit' },
  { id: 'trilhas', label: 'Jornada & Leitura', icon: 'keyboard' },
  { id: 'jogos', label: 'Jogos & RPG', icon: 'sword' },
  { id: 'criacao', label: 'Código & Estúdio', icon: 'code' },
  { id: 'conta', label: 'Loja & Social', icon: 'users' },
];

const MODULES: AreaModule[] = [
  {
    href: '/jornada',
    tab: 'trilhas',
    icon: 'keyboard',
    fruitLetter: 'J',
    title: 'Jornada Estruturada',
    meta: '55 níveis · 11 trilhas',
    description:
      'Evolua da fileira base à fluência em português e código, preservando IDs e contentVersion de cada nível.',
    cta: 'Abrir Jornada',
  },
  {
    href: '/livros',
    tab: 'trilhas',
    icon: 'book',
    fruitLetter: 'L',
    title: 'Livros em Domínio Público',
    meta: 'Capítulos sincronizados',
    description:
      'Pratique com obras clássicas em português brasileiro salvando apenas posição, WPM, erros e precisão.',
    cta: 'Ler e Digitar',
  },
  {
    href: '/velocidade',
    tab: 'trilhas',
    icon: 'gauge',
    fruitLetter: 'V',
    title: 'Teste de Velocidade',
    meta: '15s a 120s · Replay visual',
    description:
      'Linhas aleatórias por dificuldade, métricas em tempo real e replay visual de cadência sem armazenar keylogs.',
    cta: 'Iniciar Teste',
  },
  {
    href: '/canteiro',
    tab: 'jogos',
    icon: 'shield-leaf',
    fruitLetter: 'G',
    title: 'Guardiões do Viveiro',
    meta: 'Defesa 5×9 original · Solo',
    description:
      'Cultive cinco guardiãs botânicas em trilhas, colha Orvalho Solar e detenha ondas invasoras digitando palavras.',
    cta: 'Defender Viveiro',
  },
  {
    href: '/rpg',
    tab: 'jogos',
    icon: 'sword',
    fruitLetter: 'R',
    title: 'Type RPG Fight',
    meta: '3 classes · Chefes telegrafados',
    description:
      'Aventura solo por capítulos com Guerreiro, Mago ou Arqueiro. Precisão define o turno; velocidade dá bônus limitado.',
    cta: 'Entrar no RPG',
  },
  {
    href: '/jardim',
    tab: 'jogos',
    icon: 'sprout',
    fruitLetter: 'F',
    title: 'Jardim de Glifos',
    meta: 'Tower defense solo · 0 energia',
    description:
      'Plante torres rúnicas e digite glifos para proteger o Núcleo Botânico contra ondas de sombreados.',
    cta: 'Defender Jardim',
  },
  {
    href: '/corrida',
    tab: 'jogos',
    icon: 'car',
    fruitLetter: 'C',
    title: 'Corrida',
    meta: '5 mapas · Nitro e poderes',
    description:
      'Mapas progressivos acessíveis a iniciantes, carros da equipe, bots simulados rotulados e regras estritas para menores.',
    cta: 'Ir para a Pista',
  },
  {
    href: '/codinglab',
    tab: 'criacao',
    icon: 'code',
    fruitLetter: 'K',
    title: 'CodingLab',
    meta: 'Rust · TypeScript · SQL · Astro',
    description:
      'Treine sintaxe real de programação solo ou em salas privadas autorizadas por amizade.',
    cta: 'Praticar Código',
  },
  {
    href: '/estudio',
    tab: 'criacao',
    icon: 'cube',
    fruitLetter: 'E',
    title: 'Estúdio 2D / 2.5D / 3D',
    meta: 'Privado por padrão · 3D sob demanda',
    description:
      'Monte cenários em 2D e isométrico 2.5D com carregamento lazy de Three.js ao ativar o preview 3D.',
    cta: 'Abrir Estúdio',
  },
  {
    href: '/loja',
    tab: 'conta',
    icon: 'gem',
    fruitLetter: 'M',
    title: 'Economia e Cosméticos',
    meta: 'Determinístico · Sem loot box',
    description:
      'Catálogo criado pela equipe exibindo item, custo e efeito antes da troca. Bloqueado para menores de 18 anos.',
    cta: 'Ver Catálogo',
  },
  {
    href: '/social',
    tab: 'conta',
    icon: 'users',
    fruitLetter: 'S',
    title: 'Perfil, Amizades e Privacidade',
    meta: 'Chat por emoji · Denúncia real',
    description:
      'Gerencie nome público, faixa etária autodeclarada, amizades, bloqueios e proteções para menores.',
    cta: 'Gerenciar Conta',
  },
];

export default function HomeAreaTabs() {
  const [activeTab, setActiveTab] = createSignal<AreaTabId>('todas');

  const visibleModules = createMemo(() =>
    activeTab() === 'todas' ? MODULES : MODULES.filter((m) => m.tab === activeTab())
  );

  return (
    <section aria-labelledby="modulos-titulo" class="mt-10 space-y-5">
      <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 id="modulos-titulo" class="text-2xl font-bold text-[#112d1e]">
            Áreas e Abas do Bosque Tipográfico
          </h2>
          <p class="text-sm text-[#28533b] mt-1">
            Cada aba organiza uma área dedicada com sua própria tecla-ícone e frutos tipográficos.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Filtrar áreas por aba funcional"
          class="flex flex-wrap items-center gap-2"
        >
          <For each={AREA_TABS}>
            {(tab) => {
              const selected = () => activeTab() === tab.id;
              return (
                <button
                  type="button"
                  role="tab"
                  aria-selected={selected() ? 'true' : 'false'}
                  onClick={() => setActiveTab(tab.id)}
                  class={[
                    'inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all whitespace-nowrap',
                    selected()
                      ? 'bg-[#1c6b3f] text-white border-[#145130] shadow-[0_2px_0_#104226]'
                      : 'bg-[#fcfffd] text-[#1e4d33] border-[#a7d6b5] hover:bg-[#dcf0e1]',
                  ]}
                >
                  <KeycapIcon name={tab.icon} size="sm" />
                  <span>{tab.label}</span>
                </button>
              );
            }}
          </For>
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        <For each={visibleModules()}>
          {(mod, idx) => (
            <article
              class="botanical-card animate-card-enter rounded-xl p-5 flex flex-col justify-between"
              style={{ 'animation-delay': `${idx() * 35}ms` }}
            >
              <div>
                <div class="flex items-start justify-between gap-3">
                  <div class="flex items-center gap-3">
                    <KeycapIcon name={mod.icon} size="md" />
                    <div>
                      <div class="text-xs font-semibold text-[#28533b]">{mod.meta}</div>
                      <h3 class="text-lg font-bold text-[#112d1e] leading-snug">{mod.title}</h3>
                    </div>
                  </div>
                  <span
                    class="w-7 h-7 rounded-full bg-[#186139] text-white font-mono text-xs font-bold inline-flex items-center justify-center border-2 border-white shadow-xs shrink-0"
                    title={`Fruto tipográfico ${mod.fruitLetter}`}
                    aria-hidden="true"
                  >
                    {mod.fruitLetter}
                  </span>
                </div>
                <p class="text-sm text-[#28533b] mt-3">{mod.description}</p>
              </div>
              <div class="mt-5 pt-4 border-t border-[#dcf0e1]">
                <a
                  href={mod.href}
                  class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-[#1c6b3f] hover:bg-[#145330] text-white text-xs font-semibold transition-colors shadow-[0_2px_0_#104226]"
                >
                  <AppIcon name={mod.icon} class="w-3.5 h-3.5" />
                  <span>{mod.cta}</span>
                </a>
              </div>
            </article>
          )}
        </For>
      </div>
    </section>
  );
}
