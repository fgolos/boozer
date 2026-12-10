import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('boozer_plugin', ROOT / 'scripts' / 'build-boozer-plugin.py')
plugin = importlib.util.module_from_spec(spec)
spec.loader.exec_module(plugin)


class PluginChannelsTest(unittest.TestCase):
    def setUp(self):
        self.source = plugin.SOURCE.read_text(encoding='utf-8')
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def base(self, display_name, app_id):
        path = self.root / 'base.zip'
        app = {'apps': {'candidate': {'id': app_id}}}
        manifest = {
            'name': 'candidate', 'version': '1.0.0', 'apps': './.app.json',
            'interface': {'displayName': display_name},
        }
        with ZipFile(path, 'w') as archive:
            archive.writestr('.app.json', json.dumps(app))
            archive.writestr('.codex-plugin/plugin.json', json.dumps(manifest))
        return path

    def test_channel_routes_are_isolated(self):
        prod = plugin.render(self.source, 'prod')
        dev = plugin.render(self.source, 'dev')
        self.assertIn('display name: `Boozer`', prod)
        self.assertIn('https://boozer-app.vercel.app/api/mcp', prod)
        self.assertIn('display name: `Boozer DEV`', dev)
        self.assertIn('https://boozer-dev-fgolos.vercel.app/api/mcp', dev)
        self.assertNotIn('https://boozer-app.vercel.app/api/mcp', dev)
        self.assertNotIn('supabase.co/functions', prod + dev)
        self.assertIn('explicit human approval', prod)
        self.assertIn('Never transfer DEV data', dev)

    def test_build_preserves_verified_app_binding(self):
        for channel, display, app_id, skill in (
            ('prod', 'Boozer', plugin.PROD_APP_ID, 'boozer-protocol'),
            ('dev', 'Boozer DEV', plugin.DEV_APP_ID, 'boozer-dev-protocol'),
        ):
            with self.subTest(channel=channel):
                base = self.base(display, app_id)
                output = self.root / f'{channel}.zip'
                plugin.build(self.source, channel, base, '1.1.0', output)
                with ZipFile(base) as original, ZipFile(output) as result:
                    self.assertEqual(original.read('.app.json'), result.read('.app.json'))
                    self.assertEqual(
                        result.read(f'skills/{skill}/SKILL.md').decode('utf-8'),
                        plugin.render(self.source, channel),
                    )

    def test_rejects_wrong_production_and_cross_environment_bindings(self):
        base = self.base('Boozer', 'asdk_app_old')
        with self.assertRaisesRegex(ValueError, 'Wrong Production App binding'):
            plugin.build(self.source, 'prod', base, '1.1.0', self.root / 'prod.zip')
        base = self.base('Boozer DEV', plugin.PROD_APP_ID)
        with self.assertRaisesRegex(ValueError, 'Wrong DEV App binding'):
            plugin.build(self.source, 'dev', base, '1.1.0', self.root / 'dev.zip')


if __name__ == '__main__':
    unittest.main()
