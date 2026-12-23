#!/usr/bin/env python3
"""Render channel-specific skills and build private App-backed update archives."""
import argparse
import copy
import json
from pathlib import Path
import re
import stat
from zipfile import ZipFile, ZipInfo, ZIP_STORED

SOURCE = Path(__file__).resolve().parents[1] / 'plugins/boozer-protocol/skills/boozer-protocol/SKILL.md'
SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json'
APP = '.app.json'
LEGACY = '.codex-plugin/plugin.json'
ROOT = 'plugin.json'
CHANNELS = {'prod': ('Boozer', 'boozer-protocol'),
            'dev': ('Boozer DEV', 'boozer-dev-protocol')}
PROD_APP_ID = 'asdk_app_6b1a67233ecc8191a60f84298ce74281'
DEV_APP_ID = 'asdk_app_6b193ba603c08191a8c7bc03f431ef81'
PROD_ENDPOINT = 'Neon Production MCP endpoint `https://boozer-app.vercel.app/api/mcp`'
DEV_ENDPOINT = 'Neon DEV MCP endpoint `https://boozer-dev-fgolos.vercel.app/api/mcp`'


def require(condition, message):
    if not condition:
        raise ValueError(message)


def render(source, channel):
    require(source.startswith('---\nname: boozer-protocol\n'), 'Unexpected canonical skill')
    if channel == 'prod':
        return source
    # Transform explicit environment terms, not shared business rules.
    route = ('If the user requests DEV or a release/maintenance operation, stop this production workflow and use a separately authorized development/maintenance workflow; never reinterpret DEV as PROD.')
    cross = 'Never reuse an approval, draft ID or catalog ID from DEV in Production.'
    for exact in (route, cross, 'Never use Boozer DEV,', PROD_ENDPOINT):
        require(exact in source, 'Review environment transformation: ' + exact)
    dev = source.replace(route, '__DEV_ROUTE__').replace(cross, '__DEV_CROSS__')
    dev = dev.replace('Never use Boozer DEV,', '__DEV_DENY__')
    dev = dev.replace('name: boozer-protocol\n', 'name: boozer-dev-protocol\n', 1)
    dev = dev.replace('description: ', 'description: Use ONLY for explicit Boozer DEV requests or deliberate selection of Boozer DEV. Never use for ordinary Boozer requests (those belong to Production). ', 1)
    dev = dev.replace('Boozer (Production)', 'Boozer DEV').replace('display name: `Boozer`', 'display name: `Boozer DEV`')
    dev = dev.replace(PROD_ENDPOINT, DEV_ENDPOINT)
    dev = dev.replace('Production', 'DEV').replace('production project', 'development project')
    # Restore the Production mention in the discovery description.
    dev = dev.replace('those belong to DEV', 'those belong to Production', 1)
    dev = dev.replace('"prod"', '"dev"')
    dev = dev.replace('__DEV_DENY__', 'Never use Boozer (Production),')
    dev = dev.replace('__DEV_ROUTE__', 'Require an explicit DEV request or deliberate selection of Boozer DEV before any call. Ordinary Boozer requests belong to Production and are outside this skill. DEV is for synthetic fixtures, regression and explicitly requested test operations, not real purchase imports. For release/maintenance operations use a separately authorized maintenance workflow; never reinterpret DEV as PROD or silently fall back to Production.')
    dev = dev.replace('__DEV_CROSS__', 'Never reuse an approval, draft ID or catalog ID from Production in DEV. Never transfer DEV data, drafts, IDs or approvals to Production.')
    require('https://boozer-app.vercel.app/api/mcp' not in dev and '"prod"' not in dev, 'DEV routing leak')
    require('Boozer DEV' in dev and '"dev"' in dev and '__DEV_' not in dev, 'DEV routing incomplete')
    return dev


def version_tuple(version):
    require(re.fullmatch(r'(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)', version) is not None, 'Expected stable SemVer')
    return tuple(map(int, version.split('.')))


def build(source, channel, base, version, output):
    display, skill_name = CHANNELS[channel]
    with ZipFile(base) as archive:
        files = {}
        for info in archive.infolist():
            name = info.orig_filename
            parts = name.rstrip('/').split('/')
            require(name == info.filename and name and not name.startswith('/')
                    and not name.endswith('//') and '\\' not in name
                    and all(part not in ('', '.', '..') for part in parts)
                    and not re.match(r'^[A-Za-z]:', name), 'Unsafe archive path: ' + name)
            require(name not in files, 'Duplicate archive entry: ' + name)
            require(not (info.create_system == 3 and stat.S_ISLNK(info.external_attr >> 16)),
                    'Unsupported symbolic link: ' + name)
            files[name] = (archive.read(info), info)
    for name in files:
        parts = name.rstrip('/').split('/')
        require(not (name.endswith('/') and name[:-1] in files),
                'Conflicting archive paths: ' + name)
        for i in range(1, len(parts)):
            require('/'.join(parts[:i]) not in files, 'Conflicting archive paths: ' + name)
    app = json.loads(files[APP][0])
    legacy = json.loads(files[LEGACY][0])
    root = json.loads(files[ROOT][0]) if ROOT in files else None
    require(legacy['interface']['displayName'] == display and legacy['apps'] == './.app.json', 'Wrong channel or binding')
    require(legacy.get('skills', './skills') == './skills', 'Review existing skill binding')
    require(set(app['apps']) == {legacy['name']}, 'Expected one existing App binding')
    require(re.fullmatch(r'asdk_app_[a-zA-Z0-9_-]+', app['apps'][legacy['name']]['id']) is not None, 'Invalid App ID')
    if channel == 'prod':
        require(app['apps'][legacy['name']]['id'] == PROD_APP_ID, 'Wrong Production App binding')
    else:
        require(app['apps'][legacy['name']]['id'] == DEV_APP_ID, 'Wrong DEV App binding')
    require(version_tuple(version) > version_tuple(legacy['version']), 'New plugin version must increase')
    if root is None:
        require(set(legacy) <= {'name','version','description','author','interface','apps','keywords','skills'}, 'Review unsupported legacy fields')
        root = {'$schema': SCHEMA, **{k: copy.deepcopy(legacy[k]) for k in ('name','version','description','author','keywords') if k in legacy},
                'extensions': {'com.openai': {'apps': legacy['apps'], 'interface': copy.deepcopy(legacy['interface'])}}}
    require(root['$schema'] == SCHEMA and root['name'] == legacy['name'] and root['version'] == legacy['version'], 'Manifest identity mismatch')
    ext = root['extensions']['com.openai']
    require(ext['apps'] == legacy['apps'] and ext['interface'] == legacy['interface'], 'Manifest binding/presentation mismatch')
    root['version'] = legacy['version'] = version
    legacy['skills'] = './skills'
    updates = {
        ROOT: (json.dumps(root, indent=2, ensure_ascii=False) + '\n').encode('utf-8'),
        LEGACY: (json.dumps(legacy, indent=2, ensure_ascii=False) + '\n').encode('utf-8'),
        f'skills/{skill_name}/SKILL.md': render(source, channel).encode('utf-8'),
    }
    for name, content in updates.items():
        require(name + '/' not in files, 'Conflicting archive paths: ' + name)
        parts = name.split('/')
        require(all('/'.join(parts[:i]) not in files for i in range(1, len(parts))),
                'Conflicting archive paths: ' + name)
        files[name] = (content, files[name][1] if name in files else None)
    output.parent.mkdir(parents=True, exist_ok=True)
    require(output.resolve() != base.resolve(), 'Output must not overwrite base archive')
    with ZipFile(output, 'w', compression=ZIP_STORED) as archive:
        for name in sorted(files):
            content, original = files[name]
            info = ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.create_system = original.create_system if original else 3
            info.external_attr = original.external_attr if original else 0o100644 << 16
            archive.writestr(info, content)
    return output


def check(source):
    prod, dev = render(source, 'prod'), render(source, 'dev')
    require(prod == source, 'Production skill changed by rendering')
    require(dev.startswith('---\nname: boozer-dev-protocol\n'), 'DEV skill identity mismatch')
    for rule in ('## Maximum Enrichment', '## Store coordinates', '## Full-history Analytics', '## Retailer offers', '## Management', 'explicit human approval', 'Never transfer DEV data', 'Require an explicit DEV request'):
        require(rule in dev, 'Missing DEV rule: ' + rule)
    require('Never use Boozer DEV,' in prod and 'Never use Boozer (Production),' in dev, 'Opposite-channel guard missing')
    require('display name: `Boozer`' in prod and 'display name: `Boozer DEV`' in dev, 'Channel display name mismatch')
    require(all(old not in text for text in (prod, dev) for old in ('Boozer Production MCP', 'Boozer DEV MCP')), 'Obsolete app name in rendered skill')
    print('Channel rendering checks passed')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--channel', choices=CHANNELS)
    parser.add_argument('--base', type=Path, help='Private ZIP of the current installed channel package')
    parser.add_argument('--version', help='New independent plugin release version')
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    source = SOURCE.read_bytes().decode('utf-8')
    if args.check:
        check(source)
    else:
        require(all((args.channel, args.base, args.version, args.output)), 'Channel, base, version and output are required')
        check(source)
        print(build(source, args.channel, args.base, args.version, args.output))


if __name__ == '__main__':
    main()
