import React from 'react';
import {
  Apple,
  Baby,
  Cookie,
  Croissant,
  CupSoda,
  Drumstick,
  Milk,
  Package,
  Shirt,
  Snowflake,
  Sparkles,
  SprayCan,
  Wheat,
} from 'lucide-react';

export function CategoryIcon({
  iconKey,
  className = 'w-5 h-5',
}: {
  iconKey?: string;
  className?: string;
}) {
  switch (iconKey) {
    case 'wheat':
      return <Wheat className={className} />;
    case 'apple':
      return <Apple className={className} />;
    case 'milk':
      return <Milk className={className} />;
    case 'croissant':
      return <Croissant className={className} />;
    case 'cup-soda':
      return <CupSoda className={className} />;
    case 'drumstick':
      return <Drumstick className={className} />;
    case 'snowflake':
      return <Snowflake className={className} />;
    case 'baby':
      return <Baby className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'spray-can':
      return <SprayCan className={className} />;
    case 'cookie':
      return <Cookie className={className} />;
    case 'shirt':
      return <Shirt className={className} />;
    default:
      return <Package className={className} />;
  }
}

export function ProductVisual({
  imageUrl,
  title,
  iconKey,
  subtitle,
  className = 'w-full h-full',
}: {
  imageUrl?: string;
  title: string;
  iconKey?: string;
  subtitle?: string;
  className?: string;
}) {
  const [imgFailed, setImgFailed] = React.useState(false);

  React.useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  if (imageUrl && !imgFailed) {
    return (
      <img
        src={imageUrl}
        alt={title}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${className} object-cover`}
      />
    );
  }

  return (
    <div
      className={`${className} flex flex-col items-center justify-center p-5 bg-gradient-to-br from-cyan-50 via-zinc-50 to-lime-50/70 dark:from-zinc-900 dark:via-zinc-900 dark:to-cyan-950/30 text-center`}
    >
      <div className="w-12 h-12 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-[#0B7FA3] dark:text-[#44C4E8] mb-2.5">
        <CategoryIcon iconKey={iconKey} className="w-6 h-6" />
      </div>
      <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300 line-clamp-1">
        {subtitle || title}
      </span>
    </div>
  );
}
