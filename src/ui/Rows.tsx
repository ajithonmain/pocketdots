import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/** One tappable line in a group. */
export function ActionRow({
  icon,
  label,
  value,
  danger = false,
  disabled = false,
  onClick,
}: {
  icon: IconName;
  label: string;
  value?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={danger ? 'is-danger' : undefined}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} size={20} />
      <span>{label}</span>
      {value !== undefined && <span className="value">{value}</span>}
    </button>
  );
}
