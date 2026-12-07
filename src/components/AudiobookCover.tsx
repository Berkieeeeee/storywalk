import React, { useEffect, useState } from 'react';
import { View, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';
import { Glyph } from '@/components/Glyph';
import { Image } from '@/components/NativeWindImage';
import { getAudiobookCoverUrl } from '@/state/database';
import type { AudiobookCatalogDTO } from '@/state/dto';

type Props = {
  book: Pick<AudiobookCatalogDTO, 'id' | 'title' | 'coverImagePath' | 'localCoverUri'>;
  className?: string;
  placeholderClassName?: string;
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  iconSize?: number;
};

export function AudiobookCover({
  book,
  className,
  placeholderClassName,
  style,
  imageStyle,
  iconSize = 34,
}: Props) {
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);

  useEffect(() => {
    let current = true;
    setCoverFailed(false);
    if (book.localCoverUri) {
      setCoverUrl(book.localCoverUri);
      return () => {
        current = false;
      };
    }
    if (!book.coverImagePath) {
      setCoverUrl(null);
      return () => {
        current = false;
      };
    }
    if (/^https:\/\//i.test(book.coverImagePath)) {
      setCoverUrl(book.coverImagePath);
      return () => {
        current = false;
      };
    }

    setCoverUrl(null);
    void getAudiobookCoverUrl(book.id, book.coverImagePath)
      .then(({ url }) => {
        if (current) setCoverUrl(url);
      })
      .catch((error: unknown) => {
        console.warn(`Omslag van "${book.title}" ophalen mislukt:`, error);
        if (current) setCoverFailed(true);
      });
    return () => {
      current = false;
    };
  }, [book.coverImagePath, book.id, book.localCoverUri, book.title]);

  if (coverUrl && !coverFailed) {
    return (
      <Image
        source={{ uri: coverUrl, cacheKey: `audiobook-cover-${book.id}-${book.coverImagePath}` }}
        className={className}
        style={imageStyle}
        contentFit="cover"
        cachePolicy="memory-disk"
        accessibilityLabel={book.title}
        onError={() => setCoverFailed(true)}
      />
    );
  }

  return (
    <View
      className={`items-center justify-center bg-plank-peach ${className ?? ''} ${placeholderClassName ?? ''}`}
      style={style}
    >
      <Glyph name="book-open-22" size={iconSize} />
    </View>
  );
}
