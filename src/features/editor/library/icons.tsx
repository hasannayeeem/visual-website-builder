import {
  AlignLeftOutlined,
  BorderOutlined,
  FontSizeOutlined,
  LayoutOutlined,
  PictureOutlined,
} from '@ant-design/icons';
import type { ReactNode } from 'react';
import type { ComponentType } from '@/core/components/types';

/** Exhaustive icon map (SPEC §4.2). */
export const icons: Record<ComponentType, ReactNode> = {
  heading: <FontSizeOutlined aria-hidden />,
  text: <AlignLeftOutlined aria-hidden />,
  image: <PictureOutlined aria-hidden />,
  button: <BorderOutlined aria-hidden />,
  section: <LayoutOutlined aria-hidden />,
};
