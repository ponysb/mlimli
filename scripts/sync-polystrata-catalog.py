"""Refresh the offline catalog from the pinned PolyStrata source; never executes upstream code."""
import argparse
import ast
import copy
import hashlib
import json
import math
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
RELEASE = json.loads((ROOT / 'plugins/local-models/release.json').read_text())
COMMIT = RELEASE['sourceCommit']


def constants(source):
    values = {}
    class Names(ast.NodeTransformer):
        def visit_Call(self, node):
            if isinstance(node.func, ast.Name) and node.func.id == 'hf' and len(node.args) == 1:
                repo = ast.literal_eval(node.args[0])
                return ast.Constant('https://huggingface.co/' + repo + '/resolve/' + values['HF_REVISIONS'][repo] + '/')
            return node
        def visit_BinOp(self, node):
            self.generic_visit(node)
            if isinstance(node.op, ast.Add):
                return ast.Constant(ast.literal_eval(node.left) + ast.literal_eval(node.right))
            if isinstance(node.op, ast.Mult):
                return ast.Constant(ast.literal_eval(node.left) * ast.literal_eval(node.right))
            return node
        def visit_Name(self, node):
            return ast.copy_location(ast.parse(repr(values.get(node.id, node.id)), mode='eval').body, node)
        def visit_IfExp(self, node):
            test = ast.literal_eval(self.visit(node.test))
            return self.visit(node.body if test else node.orelse)
        def visit_Dict(self, node):
            pairs = [(k, v) for k, v in zip(node.keys, node.values) if not (isinstance(k, ast.Constant) and k.value == 'sha256_alt')]
            node.keys, node.values = [k for k, v in pairs], [v for k, v in pairs]
            self.generic_visit(node)
            keys, vals = [], []
            for key, value in zip(node.keys, node.values):
                if key is None and isinstance(value, ast.Dict):
                    keys.extend(value.keys); vals.extend(value.values)
                else:
                    keys.append(key); vals.append(value)
            node.keys, node.values = keys, vals
            return node
        def visit_Tuple(self, node):
            self.generic_visit(node)
            node.elts = [part for item in node.elts for part in (item.value.elts if isinstance(item, ast.Starred) and isinstance(item.value, (ast.Tuple, ast.List)) else [item])]
            return node
    for node in ast.parse(source).body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            try:
                values[node.targets[0].id] = ast.literal_eval(Names().visit(copy.deepcopy(node.value)))
            except (ValueError, TypeError, SyntaxError):
                pass
    return values


def sync(source_dir=None):
    hashes = {}
    def read(relative):
        data = ((Path(source_dir) / relative).read_bytes() if source_dir else
                urlopen(f'https://raw.githubusercontent.com/{RELEASE["repository"]}/{COMMIT}/{relative}', timeout=30).read())
        hashes[relative] = hashlib.sha256(data).hexdigest()
        return data.decode()
    setup_source = read('terminal/setup.py')
    setup = constants(setup_source)
    families = setup['FAMILIES']
    contexts = sorted({*setup['CONTEXTS'], 16384})
    rows = []
    def add(family, fam, quant, d, download=None):
        poly = fam.get('engine') == 'poly'
        title = fam['title'] + (' (Strata engine)' if family == 'qwen36-strata' else '')
        row = {'id': family + '-' + quant.lower().replace('_', '-'),
               'family': family, 'familyTitle': title, 'quant': quant, 'name': title + ' · ' + quant,
               'engine': 'strata-poly' if poly else 'strata',
               'downloadGB': round(download if download is not None else d['download_gb'], 2),
               'ramGB': d['ram_gb'], 'vramGB': fam.get('ran_on_gb', 8),
               'purpose': fam.get('about', ''), 'about': d.get('about', ''),
               'contexts': sorted({*contexts, 1048576}) if poly else contexts,
               'maxContext': 1048576 if poly else None, 'trainedContext': None if poly else 262144, 'testedContext': 131072 if poly else None,
               'nvidiaOnly': bool(d.get('nvidia_only')), 'prepareGB': d.get('prepare_gb', 0),
               'macSupported': not bool(d.get('nvidia_only')), 'experimental': bool(fam.get('experimental')),
               'amdSupported': family != 'inkling', 'license': fam.get('license', '')}
        # Keep established Qwen/Flash identities; qwen36 is now PolyStrata's different engine path.
        row['id'] = {('qwen', 'Q2_0'): 'qwen-q2', ('qwen', 'IQ3_XXS'): 'qwen-iq3',
                     ('coder', 'IQ1_M'): 'coder-iq1'}.get((family, quant), row['id'])
        rows.append(row)
    for family, fam in families.items():
        sizes = fam.get('models') or {q: d for q, d in setup['MODELS'].items() if family in d.get('families', ('qwen', 'swift'))}
        for quant, d in sizes.items():
            add(family, fam, quant, d)
    for family, fam in setup['OWN_PATH_FAMILIES'].items():
        for quant, d in fam['models'].items():
            add(family, fam, quant, d, setup['QWEN36_FILES'][fam['file'].format(q=quant)][0] / 1e9)
    fit = constants(read('terminal/strata_control/hy4_fit.py'))
    native = constants(read('terminal/strata_control/hy4_family.py'))
    for quant in reversed(fit['ORDER']):
        d = fit['BUILDS'][quant]
        size = native['FILES'][d['file']][0] + native['FILES'][native['ENGRAM_FILE']][0]
        add('hy4-flash', {'title': native['TITLE'], 'about': '220B MoE，含必需的 Engram 文件'}, quant,
            {'ram_gb': math.ceil(d['footprint_gb'])}, size / 1e9)
        rows[-1].update(contexts=sorted({*fit['CONTEXTS'], 16384}), maxContext=max(fit['CONTEXTS']), trainedContext=max(fit['CONTEXTS']))
    # Source revisions are part of the reviewed release lock; deployment never resolves main.
    native_sources = copy.deepcopy(RELEASE['modelSources'])
    previous_file = ROOT / 'plugins/local-models/catalog-data.json'
    data = {'repository': RELEASE['repository'], 'release': RELEASE['release'], 'sourceCommit': COMMIT,
            'sourceHashes': hashes, 'nativeSources': native_sources, 'modelRepositories': setup['HF_REVISIONS'], 'models': rows}
    assert len({m['id'] for m in rows}) == len(rows)
    previous_file.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
    print(f'{len(rows)} variants across {len({m["family"] for m in rows})} families')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-dir', help='Verified checkout of the pinned commit (offline source extraction)')
    sync(parser.parse_args().source_dir)
