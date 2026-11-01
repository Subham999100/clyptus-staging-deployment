// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// DashButton — primary (solid orange) and secondary (orange outline)
// buttons with the trailing arrow, rendered as a router Link when `to`
// is given. TextLink — orange "View All …  →" style link.
// ============================================================

import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

type Variant = 'primary' | 'secondary';
type Size = 'sm' | 'md' | 'lg' | 'xl';

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-[8px] font-semibold whitespace-nowrap transition-colors ' +
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action ' +
  'disabled:opacity-60 disabled:cursor-not-allowed';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-action text-on-action hover:bg-action-hover',
  // Orange text uses the darker link shade for legibility on white
  secondary: 'bg-surface text-link border border-action hover:bg-brand-soft',
};

const SIZES: Record<Size, string> = {
  sm: 'h-9 px-4 text-[13px]',
  md: 'h-10 px-5 text-sm',
  lg: 'h-12 px-6 text-[15px]',
  /** Matches the hero search fields. */
  xl: 'h-14 px-6 text-[15px]',
};

interface CommonProps {
  variant?: Variant;
  size?: Size;
  fullWidth?: boolean;
  /** Show the trailing "→" (default true). */
  arrow?: boolean;
  className?: string;
  children: React.ReactNode;
}

type LinkProps = CommonProps & { to: string; state?: unknown; href?: undefined };
/** External URL, opened in a new tab (e.g. a video-call link). */
type ExternalProps = CommonProps & { href: string; to?: undefined; 'aria-label'?: string };
type ButtonProps = CommonProps &
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'> & { to?: undefined; href?: undefined };

export type DashButtonProps = LinkProps | ExternalProps | ButtonProps;

const isLink = (props: DashButtonProps): props is LinkProps => typeof props.to === 'string';
const isExternal = (props: DashButtonProps): props is ExternalProps => typeof props.href === 'string';

export const DashButton: React.FC<DashButtonProps> = (props) => {
  const { variant = 'primary', size = 'md', fullWidth = false, arrow = true, className = '', children } = props;
  const classes = `${BASE} ${VARIANTS[variant]} ${SIZES[size]} ${fullWidth ? 'w-full' : ''} ${className}`;
  const content = (
    <>
      {children}
      {arrow && <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />}
    </>
  );

  if (isLink(props)) {
    return (
      <Link to={props.to} state={props.state} className={classes}>
        {content}
      </Link>
    );
  }

  if (isExternal(props)) {
    return (
      <a href={props.href} target="_blank" rel="noopener noreferrer" aria-label={props['aria-label']} className={classes}>
        {content}
      </a>
    );
  }

  const { variant: _v, size: _s, fullWidth: _f, arrow: _a, className: _c, children: _ch, to: _t, href: _h, type = 'button', ...rest } =
    props as ButtonProps;
  return (
    <button type={type} className={classes} {...rest}>
      {content}
    </button>
  );
};

export interface TextLinkProps {
  to: string;
  children: React.ReactNode;
  className?: string;
  /** Accessible name when the visible text is ambiguous (e.g. "View"). */
  'aria-label'?: string;
}

const TEXT_LINK =
  'inline-flex items-center gap-1 text-sm font-semibold text-link hover:text-link-hover whitespace-nowrap rounded-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action';

export const TextLink: React.FC<TextLinkProps> = ({ to, children, className = '', ...rest }) => (
  <Link to={to} className={`${TEXT_LINK} ${className}`} {...rest}>
    {children}
    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
  </Link>
);

/** Same look as TextLink, for actions without a route (e.g. "coming soon"). */
export const TextButton: React.FC<Omit<TextLinkProps, 'to'> & { onClick: () => void }> = ({ onClick, children, className = '', ...rest }) => (
  <button type="button" onClick={onClick} className={`${TEXT_LINK} ${className}`} {...rest}>
    {children}
    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
  </button>
);

export default DashButton;
