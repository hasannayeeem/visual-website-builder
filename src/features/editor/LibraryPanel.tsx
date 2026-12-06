'use client';

import { Button, Flex, Typography } from 'antd';
import { COMPONENT_TYPES } from '@/core/components/types';
import { registry } from '@/core/registry';
import { useController } from './EditorProvider';
import { icons } from './library/icons';
import { useNodeActions } from './useNodeActions';

/** Component library (FR-1, FR-2): click to add at the SPEC §8.5 position. */
export function LibraryPanel() {
  const actions = useNodeActions();
  const ready = useController() !== null;
  return (
    <div style={{ padding: 16 }}>
      <Typography.Title level={2} style={{ fontSize: 14, marginTop: 0 }}>
        Components
      </Typography.Title>
      <Flex vertical gap={8}>
        {COMPONENT_TYPES.map((type) => (
          <Button
            key={type}
            block
            icon={icons[type]}
            aria-label={`Add ${registry[type].label}`}
            data-testid={`library-item-${type}`}
            disabled={!ready}
            onClick={() => actions.add(type)}
            style={{ justifyContent: 'flex-start' }}
          >
            {registry[type].label}
          </Button>
        ))}
      </Flex>
    </div>
  );
}
