# Copyright (c) 2021-Present Datalayer, Inc.
#
# MIT License

import os

from subprocess import check_call

from hatchling.builders.hooks.plugin.interface import BuildHookInterface


here = os.path.abspath(os.path.dirname(__file__))


APP = os.path.join(here, 'app')
APP_INDEX = os.path.join(
    here, 'share', 'datalayer', 'reactor', 'apps', 'jupyter-react', 'index.html'
)


def build_serve_app():
    """Build the interface of `jupyter-react server` into share/, when it is missing.

    The app is a package of its own, never a workspace member. In the
    Datalayer workspace its dependencies are hoisted to the workspace's
    node_modules; in a plain checkout it installs its own.
    """
    if os.path.isfile(APP_INDEX):
        return
    # The app imports the plugin from the library's build (`file:..`): a
    # checkout that never built it builds it first.
    if not os.path.isfile(os.path.join(here, 'lib', 'plugin', 'index.js')):
        check_call(['npm', 'run', 'build:lib'], cwd=here)
    workspace = os.path.join(here, '..', '..', '..', '..', 'node_modules')
    if not os.path.isdir(os.path.join(APP, 'node_modules')) and not os.path.isdir(workspace):
        check_call(['npm', 'install', '--no-audit', '--no-fund'], cwd=APP)
    check_call(['npm', 'run', 'build'], cwd=APP)
    if not os.path.isfile(APP_INDEX):
        raise RuntimeError(f'The interface build finished but {APP_INDEX} is not there.')


def build_javascript():
    build_serve_app()


class JupyterBuildHook(BuildHookInterface):
    def initialize(self, version, build_data):
        if self.target_name == 'editable':
            build_javascript()
        elif self.target_name == 'wheel':
            build_javascript()
        elif self.target_name == 'sdist':
            build_javascript()
