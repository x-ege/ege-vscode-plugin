#!/usr/bin/env python3
"""Update plugin pin from a previously independently verified exact SDK ZIP.
Pass its expected digest and approved core/SDK revisions; not a download tool.
"""
import argparse,hashlib,json,pathlib,zipfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
def digest(b):return hashlib.sha256(b).hexdigest()
def main():
    p=argparse.ArgumentParser()
    p.add_argument('--zip',required=True,type=pathlib.Path)
    p.add_argument('--sha256',required=True)
    p.add_argument('--sdk',required=True)
    p.add_argument('--core',required=True)
    p.add_argument('--ccap',required=True)
    a=p.parse_args()
    assert digest(a.zip.read_bytes())==a.sha256,'Unexpected ZIP digest'
    with zipfile.ZipFile(a.zip) as z:
        prefix='ege-27.01.0/'
        def read(name):return z.read(prefix+name)
        info=json.loads(read('sdk-build-info.json'))
        assert info['version']=='27.01.0' and info['sdk_commit']==a.sdk and info['source_commit']==a.core
        assert read('source-commit.txt').decode().strip()==a.core
        assert a.ccap in read('source-submodules.txt').decode()
        provenance=json.loads(read('artifact-provenance.json'))
        assert provenance['source_commit']==a.core and provenance['version']==info['version']
        if not info['candidate_only']:
            assert info['source_tag']=='v'+info['version'] and isinstance(info['official_run_id'],int) and info['official_run_id']>0,'Formal SDK requires tag/run provenance'
            assert provenance['candidate_only'] is False and provenance['source_tag']==info['source_tag'] and provenance['official_run_id']==info['official_run_id'] and provenance['archive_sha256']==info['source_archive_sha256'],'Formal SDK provenance mismatch'
        for name,expected in provenance['files'].items():
            assert digest(read(name))==expected,'Archive payload mismatch: '+name
        names=['artifact-provenance.json','cmake/EgeSDK.cmake','source-submodules.txt','version.txt']
        if prefix+'component-provenance.json' in z.namelist():names.append('component-provenance.json')
        info.update(zip_sha256=a.sha256,zip_url='https://github.com/x-ege/xege-sdk/releases/download/v'+info['version']+'/ege-'+info['version']+'.zip',ccap_commit=a.ccap,files={name:digest(read(name)) for name in names})
        (ROOT/'sdk-pin.json').write_text(json.dumps(info,indent=2,sort_keys=True)+'\n')
    print('Pinned independently verified SDK ZIP '+a.sha256)
if __name__=='__main__':main()
