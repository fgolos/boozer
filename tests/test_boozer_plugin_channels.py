import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile, ZipInfo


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

    def test_build_preserves_supporting_files_and_manifest_configuration(self):
        base = self.base('Boozer DEV', plugin.DEV_APP_ID)
        with ZipFile(base, 'a') as archive:
            legacy = json.loads(archive.read('.codex-plugin/plugin.json'))
            root = {
                '$schema': plugin.SCHEMA, 'name': 'candidate', 'version': '1.0.0',
                'extensions': {'com.openai': {'apps': './.app.json', 'interface': legacy['interface']},
                               'example.owner': {'setting': 'preserve'}},
            }
            archive.writestr('plugin.json', json.dumps(root))
            archive.writestr('skills/boozer-dev-protocol/agents/openai.yaml', 'interface:\n  display_name: DEV\n')
            archive.writestr('skills/boozer-dev-protocol/references/guide.md', 'reference')
            executable = ZipInfo('scripts/example.sh')
            executable.create_system = 3
            executable.external_attr = 0o100755 << 16
            archive.writestr(executable, b'#!/bin/sh\n')
            archive.writestr('assets/icon.bin', b'\x00\xff')
        output = self.root / 'candidate.zip'
        plugin.build(self.source, 'dev', base, '1.1.1', output)
        with ZipFile(base) as original, ZipFile(output) as result:
            for name in ('skills/boozer-dev-protocol/agents/openai.yaml',
                         'skills/boozer-dev-protocol/references/guide.md',
                         'scripts/example.sh', 'assets/icon.bin', '.app.json'):
                self.assertEqual(original.read(name), result.read(name))
            self.assertEqual(original.getinfo('scripts/example.sh').external_attr,
                             result.getinfo('scripts/example.sh').external_attr)
            for name in ('plugin.json', '.codex-plugin/plugin.json'):
                before, after = json.loads(original.read(name)), json.loads(result.read(name))
                before['version'] = '1.1.1'
                if name == '.codex-plugin/plugin.json':
                    before['skills'] = './skills'
                self.assertEqual(before, after)
            self.assertEqual(result.read('skills/boozer-dev-protocol/SKILL.md').decode('utf-8'),
                             plugin.render(self.source, 'dev'))

    def test_rejects_inconsistent_manifests_and_skill_binding(self):
        for root_name, root_version, skill_path, message in (
            ('other', '1.0.0', './skills', 'Manifest identity mismatch'),
            ('candidate', '1.0.1', './skills', 'Manifest identity mismatch'),
            ('candidate', '1.0.0', './custom', 'Review existing skill binding'),
        ):
            with self.subTest(message=message, root_name=root_name, skill_path=skill_path):
                base = self.root / 'inconsistent.zip'
                legacy = {'name': 'candidate', 'version': '1.0.0', 'apps': './.app.json',
                          'skills': skill_path, 'interface': {'displayName': 'Boozer DEV'}}
                root = {'$schema': plugin.SCHEMA, 'name': root_name, 'version': root_version,
                        'extensions': {'com.openai': {'apps': './.app.json',
                                                      'interface': legacy['interface']}}}
                with ZipFile(base, 'w') as archive:
                    archive.writestr('.app.json', json.dumps({'apps': {'candidate': {'id': plugin.DEV_APP_ID}}}))
                    archive.writestr('.codex-plugin/plugin.json', json.dumps(legacy))
                    archive.writestr('plugin.json', json.dumps(root))
                with self.assertRaisesRegex(ValueError, message):
                    plugin.build(self.source, 'dev', base, '1.1.1', self.root / 'invalid.zip')

    def test_rejects_app_key_identity_mismatch(self):
        base = self.root / 'mismatch.zip'
        with ZipFile(base, 'w') as archive:
            archive.writestr('.app.json', json.dumps({'apps': {'other': {'id': plugin.DEV_APP_ID}}}))
            archive.writestr('.codex-plugin/plugin.json', json.dumps({
                'name': 'candidate', 'version': '1.0.0', 'apps': './.app.json',
                'interface': {'displayName': 'Boozer DEV'},
            }))
        with self.assertRaisesRegex(ValueError, 'Expected one existing App binding'):
            plugin.build(self.source, 'dev', base, '1.1.0', self.root / 'invalid.zip')

    def test_reproducible_archive_bytes(self):
        base = self.base('Boozer DEV', plugin.DEV_APP_ID)
        outputs = (self.root / 'first.zip', self.root / 'second.zip')
        for output in outputs:
            plugin.build(self.source, 'dev', base, '1.1.0', output)
        self.assertEqual(outputs[0].read_bytes(), outputs[1].read_bytes())

    def test_rejects_non_increasing_version(self):
        base = self.base('Boozer DEV', plugin.DEV_APP_ID)
        with self.assertRaisesRegex(ValueError, 'New plugin version must increase'):
            plugin.build(self.source, 'dev', base, '1.0.0', self.root / 'invalid.zip')

    def test_rejects_symlink_entries(self):
        base = self.base('Boozer DEV', plugin.DEV_APP_ID)
        link = ZipInfo('skills/link')
        link.create_system = 3
        link.external_attr = 0o120777 << 16
        with ZipFile(base, 'a') as archive:
            archive.writestr(link, 'elsewhere')
        with self.assertRaisesRegex(ValueError, 'Unsupported symbolic link'):
            plugin.build(self.source, 'dev', base, '1.1.0', self.root / 'invalid.zip')

    def test_rejects_unsafe_and_duplicate_entries(self):
        for name in ('../escape', '/absolute', 'folder\\file', '.app.json'):
            with self.subTest(name=name):
                base = self.base('Boozer DEV', plugin.DEV_APP_ID)
                with ZipFile(base, 'a') as archive:
                    if name == '.app.json':
                        import warnings
                        with warnings.catch_warnings():
                            warnings.simplefilter('ignore', UserWarning)
                            archive.writestr(name, '{}')
                    else:
                        info = ZipInfo(name)
                        info.filename = name
                        archive.writestr(info, 'invalid')
                with self.assertRaisesRegex(ValueError, 'Unsafe archive path|Duplicate archive entry'):
                    plugin.build(self.source, 'dev', base, '1.1.0', self.root / 'invalid.zip')


if __name__ == '__main__':
    unittest.main()
