import * as React from 'react';
import { useState, useMemo, useCallback } from 'react';
import { clsx } from 'clsx';
import ResizeObserver from '@rc-component/resize-observer';
import { isReactRenderable, useLayoutEffect } from '@rc-component/util';
import Item from './Item';
import useEffectState, { useBatcher } from './hooks/useEffectState';
import type { ComponentType } from './RawItem';
import RawItem from './RawItem';
import { OverflowContext } from './context';

const RESPONSIVE = 'responsive' as const;
const INVALIDATE = 'invalidate' as const;

export { OverflowContext } from './context';

export type { ComponentType } from './RawItem';

export interface OverflowProps<ItemType>
  extends Omit<React.HTMLAttributes<any>, 'prefix'> {
  prefixCls?: string;
  className?: string;
  style?: React.CSSProperties;
  data?: ItemType[];
  itemKey?: React.Key | ((item: ItemType) => React.Key);
  /** Used for `responsive`. It will limit render node to avoid perf issue */
  itemWidth?: number;
  renderItem?: (item: ItemType, info: { index: number }) => React.ReactNode;
  /** @private Do not use in your production. Render raw node that need wrap Item by developer self */
  renderRawItem?: (item: ItemType, index: number) => React.ReactElement;
  maxCount?: number | typeof RESPONSIVE | typeof INVALIDATE;
  renderRest?:
    | React.ReactNode
    | ((omittedItems: ItemType[]) => React.ReactNode);
  /** @private Do not use in your production. Render raw node that need wrap Item by developer self */
  renderRawRest?: (omittedItems: ItemType[]) => React.ReactElement;
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
  component?: ComponentType;
  itemComponent?: ComponentType;

  /** @private This API may be refactor since not well design */
  onVisibleChange?: (visibleCount: number) => void;

  /** When set to `full`, ssr will render full items by default and remove at client side */
  ssr?: 'full';
}

function defaultRenderRest<ItemType>(omittedItems: ItemType[]) {
  return `+ ${omittedItems.length} ...`;
}

function Overflow<ItemType = any>(
  props: OverflowProps<ItemType>,
  ref: React.Ref<HTMLDivElement>,
) {
  const {
    prefixCls = 'rc-overflow',
    data = [],
    renderItem,
    renderRawItem,
    itemKey,
    itemWidth = 10,
    ssr,
    style,
    className,
    maxCount,
    renderRest,
    renderRawRest,
    prefix,
    suffix,
    component: Component = 'div',
    itemComponent,
    onVisibleChange,
    ...restProps
  } = props;

  const fullySSR = ssr === 'full';

  const notifyEffectUpdate = useBatcher();

  const [containerWidth, setContainerWidth] = useEffectState<number>(
    notifyEffectUpdate,
    null,
  );
  const mergedContainerWidth = containerWidth || 0;

  const [itemWidths, setItemWidths] = useEffectState(
    notifyEffectUpdate,
    new Map<React.Key, number>(),
  );

  const [prevRestWidth, setPrevRestWidth] = useEffectState<number>(
    notifyEffectUpdate,
    0,
  );
  const [restWidth, setRestWidth] = useEffectState<number>(
    notifyEffectUpdate,
    0,
  );

  const [prefixWidth, setPrefixWidth] = useEffectState<number>(
    notifyEffectUpdate,
    0,
  );
  const [suffixWidth, setSuffixWidth] = useEffectState<number>(
    notifyEffectUpdate,
    0,
  );
  const [suffixFixedStart, setSuffixFixedStart] = useState<number>(null);

  const [displayCount, setDisplayCount] = useState<number>(null);
  const mergedDisplayCount = React.useMemo(() => {
    if (displayCount === null && fullySSR) {
      return Number.MAX_SAFE_INTEGER;
    }

    return displayCount || 0;
  }, [displayCount, containerWidth]);

  const [restReady, setRestReady] = useState(false);

  const itemPrefixCls = `${prefixCls}-item`;

  // Always use the max width to avoid blink
  const mergedRestWidth = Math.max(prevRestWidth, restWidth);

  // ================================= Data =================================
  const isResponsive = maxCount === RESPONSIVE;
  const shouldResponsive = data.length && isResponsive;
  const invalidate = maxCount === INVALIDATE;

  /**
   * When is `responsive`, we will always render rest node to get the real width of it for calculation
   */
  const showRest =
    shouldResponsive ||
    (typeof maxCount === 'number' && data.length > maxCount);

  const mergedData = useMemo(() => {
    let items = data;

    if (shouldResponsive) {
      if (containerWidth === null && fullySSR) {
        items = data;
      } else {
        items = data.slice(
          0,
          Math.min(data.length, mergedContainerWidth / itemWidth),
        );
      }
    } else if (typeof maxCount === 'number') {
      items = data.slice(0, maxCount);
    }

    return items;
  }, [data, itemWidth, containerWidth, maxCount, shouldResponsive]);

  const omittedItems = useMemo(() => {
    if (shouldResponsive) {
      return data.slice(mergedDisplayCount + 1);
    }
    return data.slice(mergedData.length);
  }, [data, mergedData, shouldResponsive, mergedDisplayCount]);

  // ================================= Item =================================
  const getKey = useCallback(
    (item: ItemType, index: number) => {
      if (typeof itemKey === 'function') {
        return itemKey(item);
      }
      return (
        (itemKey !== undefined && itemKey !== null
          ? (item as any)?.[itemKey as keyof any]
          : undefined) ?? index
      );
    },
    [itemKey],
  );

  const mergedRenderItem = useCallback(
    (item: ItemType, info: { index: number }) =>
      renderItem ? renderItem(item, info) : (item as React.ReactNode),
    [renderItem],
  );

  function updateDisplayCount(
    count: number,
    suffixFixedStartVal: number,
    notReady?: boolean,
  ) {
    // React 18 will sync render even when the value is same in some case.
    // We take `mergedData` as deps which may cause dead loop if it's dynamic generate.
    // ref: https://github.com/ant-design/ant-design/issues/36559
    if (
      displayCount === count &&
      (suffixFixedStartVal === undefined ||
        suffixFixedStartVal === suffixFixedStart)
    ) {
      return;
    }

    setDisplayCount(count);
    if (!notReady) {
      setRestReady(count < data.length - 1);

      onVisibleChange?.(count);
    }

    if (suffixFixedStartVal !== undefined) {
      setSuffixFixedStart(suffixFixedStartVal);
    }
  }

  // ================================= Size =================================
  function onOverflowResize(_: object, element: HTMLElement) {
    setContainerWidth(element.clientWidth);
  }

  function registerSize(key: React.Key, width: number | null) {
    setItemWidths(origin => {
      const clone = new Map(origin);

      if (width === null) {
        clone.delete(key);
      } else {
        clone.set(key, width);
      }
      return clone;
    });
  }

  function registerOverflowSize(_: React.Key, width: number | null) {
    setRestWidth(width!);
    setPrevRestWidth(restWidth);
  }

  function registerPrefixSize(_: React.Key, width: number | null) {
    setPrefixWidth(width!);
  }

  function registerSuffixSize(_: React.Key, width: number | null) {
    setSuffixWidth(width!);
  }

  // ================================ Effect ================================
  function getItemWidth(index: number) {
    return itemWidths.get(getKey(mergedData[index], index));
  }

  useLayoutEffect(() => {
    if (
      mergedContainerWidth &&
      typeof mergedRestWidth === 'number' &&
      mergedData
    ) {
      let totalWidth = prefixWidth + suffixWidth;

      const len = mergedData.length;
      const lastIndex = len - 1;

      // When data count change to 0, reset this since not loop will reach
      if (!len) {
        updateDisplayCount(0, null);
        return;
      }

      for (let i = 0; i < len; i += 1) {
        let currentItemWidth = getItemWidth(i);

        // Fully will always render
        if (fullySSR) {
          currentItemWidth = currentItemWidth || 0;
        }

        // Break since data not ready
        if (currentItemWidth === undefined) {
          updateDisplayCount(i - 1, undefined, true);
          break;
        }

        // Find best match
        totalWidth += currentItemWidth;

        if (
          // Only one means `totalWidth` is the final width
          (lastIndex === 0 && totalWidth <= mergedContainerWidth) ||
          // Last two width will be the final width
          (i === lastIndex - 1 &&
            totalWidth + getItemWidth(lastIndex)! <= mergedContainerWidth)
        ) {
          // Additional check if match the end
          updateDisplayCount(lastIndex, null);
          break;
        } else if (totalWidth + mergedRestWidth > mergedContainerWidth) {
          // Can not hold all the content to show rest
          updateDisplayCount(
            i - 1,
            totalWidth - currentItemWidth - suffixWidth + restWidth,
          );
          break;
        }
      }

      if (
        isReactRenderable(suffix) &&
        getItemWidth(0) + suffixWidth > mergedContainerWidth
      ) {
        setSuffixFixedStart(null);
      }
    }
  }, [
    mergedContainerWidth,
    itemWidths,
    restWidth,
    prefixWidth,
    suffixWidth,
    getKey,
    mergedData,
  ]);

  // ================================ Render ================================
  const displayRest = restReady && !!omittedItems.length;

  const isFullySSRResponsiveFirstRender =
    fullySSR && shouldResponsive && containerWidth === null;
  const fullySSRFirstRenderStyle: React.CSSProperties = {
    maxWidth: 0,
    padding: 0,
    margin: 0,
    borderWidth: 0,
    overflowX: 'hidden',
  };

  let suffixStyle: React.CSSProperties = isFullySSRResponsiveFirstRender
    ? fullySSRFirstRenderStyle
    : {};
  if (suffixFixedStart !== null && shouldResponsive) {
    suffixStyle = {
      position: 'absolute',
      top: 0,
      insetInlineStart: suffixFixedStart,
    };
  }

  const itemSharedProps = {
    prefixCls: itemPrefixCls,
    responsive: shouldResponsive,
    component: itemComponent,
    invalidate,
    style: isFullySSRResponsiveFirstRender
      ? fullySSRFirstRenderStyle
      : undefined,
  };

  // >>>>> Choice render fun by `renderRawItem`
  const internalRenderItemNode = renderRawItem
    ? (item: ItemType, index: number) => {
        const key = getKey(item, index);
        const isIdxCheckPass = index <= mergedDisplayCount;
        // in `ssr="full"` case, item's `display` will be set to `true` when either condition is met:
        // 1) at initial render; 2) its corresponding width is valid and pass the index check
        const shouldDisplay = fullySSR
          ? isFullySSRResponsiveFirstRender ||
            (isIdxCheckPass && getItemWidth(index) > 0)
          : isIdxCheckPass;
        return (
          <OverflowContext.Provider
            key={key}
            value={{
              ...itemSharedProps,
              order: index,
              item,
              itemKey: key,
              registerSize,
              display: shouldDisplay,
            }}
          >
            {renderRawItem(item, index)}
          </OverflowContext.Provider>
        );
      }
    : (item: ItemType, index: number) => {
        const key = getKey(item, index);
        const isIdxCheckPass = index <= mergedDisplayCount;
        // in `ssr="full"` case, item's `display` will be set to `true` when either condition is met:
        // 1) at initial render; 2) its corresponding width is valid and pass the index check
        const shouldDisplay = fullySSR
          ? isFullySSRResponsiveFirstRender ||
            (isIdxCheckPass && getItemWidth(index) > 0)
          : isIdxCheckPass;
        return (
          <Item
            {...itemSharedProps}
            order={index}
            key={key}
            item={item}
            renderItem={mergedRenderItem}
            itemKey={key}
            registerSize={registerSize}
            display={shouldDisplay}
          />
        );
      };

  // >>>>> Rest node
  const restContextProps = {
    order: displayRest ? mergedDisplayCount : Number.MAX_SAFE_INTEGER,
    className: `${itemPrefixCls}-rest`,
    registerSize: registerOverflowSize,
    display: displayRest,
  };

  const mergedRenderRest = renderRest || defaultRenderRest;

  const restNode = renderRawRest ? (
    <OverflowContext.Provider
      value={{ ...itemSharedProps, ...restContextProps }}
    >
      {renderRawRest(omittedItems)}
    </OverflowContext.Provider>
  ) : (
    <Item {...itemSharedProps} {...restContextProps}>
      {typeof mergedRenderRest === 'function'
        ? mergedRenderRest(omittedItems)
        : mergedRenderRest}
    </Item>
  );

  const overflowNode = (
    <Component
      className={clsx(!invalidate && prefixCls, className)}
      style={style}
      ref={ref}
      {...restProps}
    >
      {/* Prefix Node */}
      {isReactRenderable(prefix) && (
        <Item
          {...itemSharedProps}
          responsive={isResponsive}
          responsiveDisabled={!shouldResponsive}
          order={-1}
          className={`${itemPrefixCls}-prefix`}
          registerSize={registerPrefixSize}
          display
        >
          {prefix}
        </Item>
      )}

      {mergedData.map(internalRenderItemNode)}

      {/* Rest Count Item */}
      {showRest ? restNode : null}

      {/* Suffix Node */}
      {isReactRenderable(suffix) && (
        <Item
          {...itemSharedProps}
          responsive={isResponsive}
          responsiveDisabled={!shouldResponsive}
          order={mergedDisplayCount}
          className={`${itemPrefixCls}-suffix`}
          registerSize={registerSuffixSize}
          display
          style={suffixStyle}
        >
          {suffix}
        </Item>
      )}
    </Component>
  );

  return isResponsive ? (
    <ResizeObserver onResize={onOverflowResize} disabled={!shouldResponsive}>
      {overflowNode}
    </ResizeObserver>
  ) : (
    overflowNode
  );
}

const ForwardOverflow = React.forwardRef(Overflow);

type ForwardOverflowType = <ItemType = any>(
  props: React.PropsWithChildren<OverflowProps<ItemType>> & {
    ref?: React.Ref<HTMLDivElement>;
  },
) => React.ReactElement;

type FilledOverflowType = ForwardOverflowType & {
  Item: typeof RawItem;
  RESPONSIVE: typeof RESPONSIVE;
  /** Will work as normal `component`. Skip patch props like `prefixCls`. */
  INVALIDATE: typeof INVALIDATE;
};

((ForwardOverflow as unknown) as FilledOverflowType).Item = RawItem;
((ForwardOverflow as unknown) as FilledOverflowType).RESPONSIVE = RESPONSIVE;
((ForwardOverflow as unknown) as FilledOverflowType).INVALIDATE = INVALIDATE;

if (process.env.NODE_ENV !== 'production') {
  ForwardOverflow.displayName = 'Overflow';
}

// Convert to generic type
export default (ForwardOverflow as unknown) as FilledOverflowType;
