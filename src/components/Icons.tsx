export type IconName =
  | 'keyboard'
  | 'book'
  | 'gauge'
  | 'sprout'
  | 'shield-leaf'
  | 'sword'
  | 'car'
  | 'code'
  | 'cube'
  | 'gem'
  | 'users'
  | 'bolt'
  | 'heart'
  | 'sun'
  | 'wand'
  | 'bow'
  | 'volume'
  | 'mute'
  | 'pause'
  | 'play'
  | 'restart'
  | 'compass'
  | 'scroll'
  | 'trophy'
  | 'check'
  | 'tree-fruit';

export function AppIcon(props: { name: IconName; class?: string; label?: string }) {
  const cls = () => props.class ?? 'w-4 h-4 shrink-0';
  const ariaHidden = () => (props.label ? undefined : 'true');

  const paths = () => {
    switch (props.name) {
      case 'keyboard':
        return (
          <>
            <rect x="2" y="5" width="20" height="14" rx="2.5" />
            <path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M8 16h8" />
          </>
        );
      case 'book':
        return (
          <>
            <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z" />
            <path d="M4 5.5v16M8 7h8M8 11h6" />
          </>
        );
      case 'gauge':
        return (
          <>
            <path d="M12 14l4-4" />
            <path d="M3.34 17A9.5 9.5 0 1 1 20.66 17" />
            <circle cx="12" cy="14" r="1.5" />
          </>
        );
      case 'sprout':
        return (
          <>
            <path d="M12 21v-9" />
            <path d="M12 12C12 7.5 15.5 4.5 20 5c0 4.5-3 7-8 7z" />
            <path d="M12 14c0-3.8-2.8-6.5-7-6.5 0 4 2.5 6.5 7 6.5z" />
          </>
        );
      case 'tree-fruit':
        return (
          <>
            <path d="M12 15.5v-3.5M12 15.5l-3.5 1.8M12 15.5l3.5 1.8" />
            <path d="M12 2.5a4.8 4.8 0 0 0-4.6 6.4A3.5 3.5 0 0 0 8.5 12h7a3.5 3.5 0 0 0 1.1-3.1A4.8 4.8 0 0 0 12 2.5z" />
            <rect x="8.8" y="6.2" width="2.6" height="2.6" rx="0.6" />
            <rect x="12.6" y="6.8" width="2.6" height="2.6" rx="0.6" />
            <path d="M9.5 18.2a2.2 2.2 0 0 0 0 3.6h2.2v-3.6zM14.5 18.2a2.2 2.2 0 0 1 0 3.6h-2.2v-3.6z" />
          </>
        );
      case 'shield-leaf':
        return (
          <>
            <path d="M12 3l7 3v5.5c0 4.6-3 8.4-7 9.5-4-1.1-7-4.9-7-9.5V6l7-3z" />
            <path d="M12 8v8M12 12c2.5 0 4-1.5 4-3.5" />
          </>
        );
      case 'sword':
        return (
          <>
            <path d="M19 4l-9.5 9.5M14.5 4H19v4.5" />
            <path d="M7.5 11.5l5 5M5 19l4-4M4 20l2-2" />
          </>
        );
      case 'wand':
        return (
          <>
            <path d="M4 20L15 9" />
            <path d="M15 4v3M15 11v3M10 9h3M17 9h3M12.5 6.5l1.5 1.5M18 12l1.5 1.5" />
          </>
        );
      case 'bow':
        return (
          <>
            <path d="M5 4c6 2 10 6 12 12M5 4l12 12M19 5l-9 9M15 5h4v4" />
          </>
        );
      case 'car':
        return (
          <>
            <path d="M3 13l2-5.5A2 2 0 0 1 6.9 6h10.2a2 2 0 0 1 1.9 1.5L21 13v5h-2v-1.5H5V18H3v-5z" />
            <circle cx="7" cy="14" r="1.3" />
            <circle cx="17" cy="14" r="1.3" />
            <path d="M5.5 10.5h13" />
          </>
        );
      case 'code':
        return (
          <>
            <path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14" />
          </>
        );
      case 'cube':
        return (
          <>
            <path d="M12 2.5L20 7v10l-8 4.5L4 17V7l8-4.5z" />
            <path d="M12 12l8-5M12 12L4 7M12 12v9.5" />
          </>
        );
      case 'gem':
        return (
          <>
            <path d="M6 4h12l4 5.5L12 21 2 9.5 6 4z" />
            <path d="M2 9.5h20M8.5 4l3.5 5.5L15.5 4M12 9.5V21" />
          </>
        );
      case 'users':
        return (
          <>
            <circle cx="9" cy="8.5" r="3" />
            <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
            <circle cx="16.5" cy="9.5" r="2.2" />
            <path d="M16.5 14.5c2 0 3.7 1.3 4.2 3.5" />
          </>
        );
      case 'bolt':
        return <path d="M13 2L4.5 13H12l-1 9 8.5-11H12l1-9z" />;
      case 'heart':
        return (
          <path d="M12 20.5s-7.5-4.7-7.5-10A4.3 4.3 0 0 1 8.8 6c1.5 0 2.6.8 3.2 1.8C12.6 6.8 13.7 6 15.2 6a4.3 4.3 0 0 1 4.3 4.5c0 5.3-7.5 10-7.5 10z" />
        );
      case 'sun':
        return (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2.5M12 19.5V22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M2 12h2.5M19.5 12H22M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
          </>
        );
      case 'volume':
        return (
          <>
            <path d="M4 9.5h4l5-4v13l-5-4H4z" />
            <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />
          </>
        );
      case 'mute':
        return (
          <>
            <path d="M4 9.5h4l5-4v13l-5-4H4z" />
            <path d="M16 9l5 6M21 9l-5 6" />
          </>
        );
      case 'pause':
        return <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />;
      case 'play':
        return <path d="M7 5l12 7-12 7V5z" />;
      case 'restart':
        return (
          <>
            <path d="M4 12a8 8 0 1 0 2.3-5.6L4 8.5" />
            <path d="M4 4v4.5h4.5" />
          </>
        );
      case 'compass':
        return (
          <>
            <circle cx="12" cy="12" r="9" />
            <path d="M15.5 8.5l-2 5.5-5.5 2 2-5.5 5.5-2z" />
          </>
        );
      case 'scroll':
        return (
          <>
            <path d="M6 4h11a3 3 0 0 1 3 3v1H8V7a3 3 0 0 0-3-3z" />
            <path d="M6 4v13a3 3 0 0 0 3 3h9V8" />
            <path d="M10 12h5M10 15.5h4" />
          </>
        );
      case 'trophy':
        return (
          <>
            <path d="M7 4h10v5a5 5 0 0 1-10 0V4z" />
            <path d="M7 6H4.5A1.5 1.5 0 0 0 3 7.5C3 9.5 4.8 11 7 11M17 6h2.5A1.5 1.5 0 0 1 21 7.5c0 2-1.8 3.5-4 3.5M12 14v4M8.5 20h7" />
          </>
        );
      case 'check':
        return <path d="M5 12.5l4.5 4.5L19 7.5" />;
    }
  };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      class={cls()}
      aria-hidden={ariaHidden()}
      aria-label={props.label}
      role={props.label ? 'img' : undefined}
    >
      {paths()}
    </svg>
  );
}

/**
 * Tecla como ícone com um ícone interno específico para cada área,
 * sempre com traço branco nítido sobre face verde floresta/pastel.
 */
export function KeycapIcon(props: {
  name: IconName;
  size?: 'sm' | 'md' | 'lg';
  label?: string;
}) {
  const boxClass = () =>
    props.size === 'lg'
      ? 'w-11 h-11 rounded-xl'
      : props.size === 'sm'
        ? 'w-6 h-6 rounded-md'
        : 'w-9 h-9 rounded-lg';

  const iconClass = () =>
    props.size === 'lg' ? 'w-5 h-5' : props.size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  return (
    <span class={['keycap-icon shrink-0', boxClass()].join(' ')} aria-hidden={props.label ? undefined : 'true'}>
      <AppIcon name={props.name} class={iconClass()} label={props.label} />
    </span>
  );
}
