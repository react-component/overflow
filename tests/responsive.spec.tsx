import React from 'react';
import { act } from '@testing-library/react';
import Overflow from '../src';
import { mount } from './wrapper';

interface ItemType {
  label: React.ReactNode;
  key: React.Key;
}

function renderItem(item: ItemType) {
  return item.label;
}

describe('Overflow.Responsive', () => {
  function getData(count: number) {
    return new Array(count).fill(undefined).map((_, index) => ({
      label: `Label ${index}`,
      key: `k-${index}`,
    }));
  }

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it.each([
    [15, 20, 0],
    [20, 20, 0],
    [60, 20, 2],
    [60, 10, 3],
    [100, 20, 4],
    [120, 20, 6],
  ])(
    'reserves the rest indicator in %ipx with %ipx items and an itemWidth hint',
    async (width, itemWidth, visible) => {
      const wrapper = mount(
        <Overflow<ItemType>
          data={getData(6)}
          itemKey="key"
          renderItem={renderItem}
          maxCount="responsive"
          itemWidth={20}
        />,
      );
      await wrapper.initSize(width, itemWidth);

      let shown = 0;
      wrapper.findItems().forEach(item => {
        if (item.props().display) shown += 1;
      });
      expect(shown).toBe(visible);
      expect(wrapper.findRest().props().display).toBe(visible < 6);
      if (visible < 6) {
        expect(wrapper.findRest().text()).toBe(`+ ${6 - visible} ...`);
      }
    },
  );

  it('basic', async () => {
    const wrapper = mount(
      <Overflow<ItemType>
        data={getData(6)}
        renderItem={renderItem}
        maxCount="responsive"
      />,
    );

    await wrapper.initSize(100, 20); // [0][1][2][3][4][+2](5)(6)
    expect(wrapper.findItems()).toHaveLength(6);
    [true, true, true, true, false, false].forEach((display, i) => {
      expect(wrapper.findItems().at(i).props().display).toBe(display);
    });
    expect(wrapper.findRest()).toHaveLength(1);
    expect(wrapper.findRest().text()).toEqual('+ 2 ...');
    expect(
      wrapper.findItems().find('div').last().prop('aria-hidden'),
    ).toBeTruthy();
  });

  it('only one', async () => {
    const wrapper = mount(
      <Overflow<ItemType>
        data={getData(1)}
        itemKey="key"
        renderItem={renderItem}
        maxCount="responsive"
      />,
    );
    await wrapper.initSize(100, 20);

    expect(wrapper.findItems()).toHaveLength(1);
    expect(wrapper.findRest().props().display).toBeFalsy();
  });

  it('just fit', async () => {
    const wrapper = mount(
      <Overflow<ItemType>
        data={getData(1)}
        itemKey="key"
        renderItem={renderItem}
        maxCount="responsive"
      />,
    );
    await wrapper.initSize(20, 20);

    expect(wrapper.findItems()).toHaveLength(1);
    expect(wrapper.findRest().props().display).toBeFalsy();
  });

  it('remove to clean up', async () => {
    const data = getData(6);

    const wrapper = mount(
      <Overflow<ItemType>
        data={data}
        itemKey="key"
        renderItem={renderItem}
        maxCount="responsive"
      />,
    );
    await wrapper.initSize(100, 20);

    // Remove one (Just fit the container width)
    const newData = [...data];
    newData.splice(1, 1);
    wrapper.setProps({ data: newData });
    wrapper.update();

    expect(wrapper.findItems()).toHaveLength(5);
    expect(wrapper.findRest().props().display).toBeFalsy();

    // Remove one (More place for container)
    const restData = [...newData];
    restData.splice(1, 2);
    restData.push({
      label: 'Additional',
      key: 'additional',
    });
    wrapper.setProps({ data: restData });
    wrapper.update();

    expect(wrapper.findItems()).toHaveLength(4);
    expect(wrapper.findRest().props().display).toBeFalsy();
  });

  it('none to overflow', async () => {
    const data = getData(5);

    const wrapper = mount(
      <Overflow<ItemType>
        data={data}
        itemKey="key"
        renderItem={renderItem}
        maxCount="responsive"
      />,
    );

    await wrapper.initSize(100, 20);
    expect(wrapper.findItems()).toHaveLength(5);
    expect(wrapper.findRest().props().display).toBeFalsy();

    // Add one
    const newData: ItemType[] = [
      {
        label: 'Additional',
        key: 'additional',
      },
      ...data,
    ];
    wrapper.setProps({ data: newData });
    wrapper.update();

    // Currently resize observer not trigger, rest node is not ready
    expect(wrapper.findItems()).toHaveLength(6);
    expect(wrapper.findRest().props().display).toBeFalsy();

    // Trigger resize, node ready
    await wrapper.triggerItemResize(0, 20);
    expect(wrapper.findItems()).toHaveLength(6);
    expect(wrapper.findRest().props().display).toBeTruthy();
  });

  it('unmount no error', async () => {
    const wrapper = mount(
      <Overflow<ItemType>
        data={getData(1)}
        itemKey="key"
        renderItem={renderItem}
        maxCount="responsive"
      />,
    );

    await wrapper.initSize(100, 20);

    wrapper.unmount();

    act(() => {
      jest.runAllTimers();
    });
  });

  describe('suffix', () => {
    it('ping the position', async () => {
      const wrapper = mount(
        <Overflow<ItemType>
          data={getData(10)}
          itemKey="key"
          renderItem={renderItem}
          maxCount="responsive"
          suffix="Bamboo"
        />,
      );

      await wrapper.initSize(100, 20);

      expect(wrapper.findSuffix().props().style).toEqual(
        expect.objectContaining({
          position: 'absolute',
          top: 0,
          insetInlineStart: 80,
        }),
      );
    });

    it('too long to pin', async () => {
      const wrapper = mount(
        <Overflow<ItemType>
          data={getData(1)}
          itemKey="key"
          renderItem={renderItem}
          maxCount="responsive"
          suffix="Bamboo"
        />,
      );

      await wrapper.initSize(100, 20);
      await wrapper.triggerItemResize(0, 90);

      expect(wrapper.findSuffix().props().style.position).toBeFalsy();
    });

    it('clears the pinned position for a numeric zero suffix', async () => {
      const wrapper = mount(
        <Overflow<ItemType>
          data={getData(10)}
          itemKey="key"
          renderItem={renderItem}
          maxCount="responsive"
          suffix={0}
        />,
      );

      await wrapper.initSize(100, 20);
      expect(wrapper.findSuffix().props().style.position).toBe('absolute');

      await wrapper.triggerItemResize(0, 90);
      expect(wrapper.findSuffix().props().style.position).toBeFalsy();
    });

    it('long to short should keep correct position', async () => {
      const wrapper = mount(
        <Overflow<ItemType>
          data={getData(3)}
          itemKey="key"
          renderItem={renderItem}
          maxCount="responsive"
          suffix="Bamboo"
        />,
      );

      await wrapper.initSize(20, 20);
      wrapper.setProps({ data: [] });

      expect(wrapper.findRest()).toHaveLength(0);
      expect(wrapper.findSuffix().props().style.position).toBeFalsy();
    });
  });

  describe('prefix', () => {
    it('should render prefix when provided', async () => {
      const wrapper = mount(
        <Overflow<ItemType>
          data={getData(5)}
          itemKey="key"
          renderItem={renderItem}
          maxCount="responsive"
          prefix="Label:"
        />,
      );

      await wrapper.initSize(100, 20);

      // Should render prefix
      expect(wrapper.findPrefix()).toHaveLength(1);
      expect(wrapper.findPrefix().text()).toBe('Label:');
    });

    it('should not render prefix when not provided', async () => {
      const wrapper = mount(
        <Overflow<ItemType>
          data={getData(5)}
          itemKey="key"
          renderItem={renderItem}
          maxCount="responsive"
        />,
      );

      await wrapper.initSize(100, 20);

      expect(wrapper.findPrefix()).toHaveLength(0);
    });

    it('should show overflow with prefix taking space', async () => {
      const wrapper = mount(
        <Overflow<ItemType>
          data={getData(10)}
          itemKey="key"
          renderItem={renderItem}
          maxCount="responsive"
          prefix="Label:"
        />,
      );

      // Very small container to ensure overflow
      await wrapper.initSize(60, 20);

      // Should have prefix
      expect(wrapper.findPrefix()).toHaveLength(1);

      // Should show rest due to limited space
      expect(wrapper.findRest()).toHaveLength(1);

      // Should show limited number of items
      expect(wrapper.findItems().length).toBeGreaterThan(0);
      expect(wrapper.findItems().length).toBeLessThan(10);
    });
  });

  it('render rest directly', async () => {
    const wrapper = mount(
      <Overflow<ItemType>
        data={getData(10)}
        itemKey="key"
        renderItem={renderItem}
        maxCount="responsive"
        renderRawRest={omitItems => {
          return (
            <Overflow.Item component="span" className="custom-rest">
              {omitItems.length}
            </Overflow.Item>
          );
        }}
      />,
    );

    await wrapper.initSize(100, 20);

    expect(wrapper.find('span.custom-rest').text()).toEqual('6');
  });
});
