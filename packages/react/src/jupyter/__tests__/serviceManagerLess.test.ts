/*
 * Copyright (c) 2021-2023 Datalayer, Inc.
 *
 * MIT License
 */

import { ServerConnection } from '@jupyterlab/services';
import { ServiceManagerLess } from '../services/ServiceManagerLess';
import { TranslatorConnectorLess } from '../services/TranslatorConnectorLess';

/** Fails when a promise has not settled: whoever awaits it would wait for ever. */
const settled = <T>(promise: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error('still pending')), 200);
    }),
  ]).finally(() => clearTimeout(timer));
};

describe('the services with no server', () => {
  let request: jest.SpyInstance;
  beforeEach(() => {
    request = jest
      .spyOn(ServerConnection, 'makeRequest')
      .mockRejectedValue(new Error('no server is asked'));
  });
  afterEach(() => {
    expect(request).not.toHaveBeenCalled();
    request.mockRestore();
  });

  it('answers the settings in the page, and remembers what is saved there', async () => {
    const { settings } = new ServiceManagerLess();
    expect((await settled(settings.fetch('a:b')))?.raw).toBe('{}');
    await settled(settings.save('a:b', '{"c": 1}'));
    expect((await settled(settings.fetch('a:b')))?.raw).toBe('{"c": 1}');
  });

  it('gives the plugins that cannot start without one their defaults', async () => {
    const { settings } = new ServiceManagerLess();
    const { ids, values } = await settled(settings.list());
    expect(values.map(({ id }) => id)).toEqual(ids);
    const value = (id: string, key: string) =>
      values.find(one => one.id === id)?.schema.properties?.[key].default;
    expect(value('@jupyterlab/translation-extension:plugin', 'locale')).toBe(
      'default'
    );
    expect(value('@jupyterlab/mainmenu-extension:plugin', 'menus')).toEqual([]);
    expect(
      value('@jupyterlab/shortcuts-extension:shortcuts', 'shortcuts')
    ).toEqual([]);
  });

  it('saves and removes a workspace without asking anybody', async () => {
    const { workspaces } = new ServiceManagerLess();
    await settled(workspaces.save('w', {} as any));
    await settled(workspaces.remove('w'));
  });

  it('leaves nobody waiting on its kernels and sessions', async () => {
    const { kernels, kernelspecs, sessions } = new ServiceManagerLess();
    await settled(kernels.refreshRunning());
    await settled(kernelspecs.refreshSpecs());
    await settled(sessions.refreshRunning());
    await settled(sessions.stopIfNeeded('a.ipynb'));
    expect(await settled(kernels.findById('k'))).toBeUndefined();
    expect(await settled(sessions.findByPath('a.ipynb'))).toBeUndefined();
  });

  it('has no translations to give', async () => {
    expect(await settled(new TranslatorConnectorLess().fetch())).toEqual({
      data: {},
      message: '',
    });
  });
});
