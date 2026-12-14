"""Round 3 parser, preprocessing, rule, transport and browser regressions."""
import io
import json
from pathlib import Path
import re
import subprocess
import tempfile
from unittest.mock import Mock, patch

import numpy as np
import pytest

from irana import cli, interpret, jcamp, peakfind, preprocess, server
from test_shape_baselines import javascript, ROOT


def read_jcamp(text):
    with tempfile.NamedTemporaryFile(suffix='.dx', mode='w') as f:
        f.write(text); f.flush()
        return jcamp.read_jcamp_text(f.name)


@pytest.mark.parametrize('prefix', ['##TITLE= Spectrum with ##XYDATA= inside title',
                                   '$$ fake ##XYDATA=(X++(Y..Y))',
                                   '##TITLE= valid $$ ##XYDATA= fake'])
def test_jcamp_table_marker_is_a_real_header(prefix):
    text=prefix+'\n##XYDATA=(XY..XY)\n2000 0.1\n1900 0.2\n##END='
    x,y=read_jcamp(text)
    assert x == [2000,1900] and y == [.1,.2]
    js=javascript('parseJcamp(c.text)',dict(text=text))
    assert (js['x'],js['y']) == (x,y)


def test_jcamp_zero_increment_uses_printed_axis():
    text='##FIRSTX=999\n##DELTAX=0\n##XYDATA=(X++(Y..Y))\n2000 1 2\n1900 3 4\n##END='
    x,y=read_jcamp(text)
    assert x == [2000,2000,1900,1900] and y == [1,2,3,4]
    js=javascript('parseJcamp(c.text)',dict(text=text))
    assert (js['x'],js['y']) == (x,y)


@pytest.mark.parametrize('header',['##XFACTOR=inf','##YFACTOR=nan','##XFACTOR=1e400'])
def test_nonfinite_header_numbers_fall_back(header):
    text=header+'\n##XYDATA=(XY..XY)\n2000 1\n1900 2\n##END='
    x,y=read_jcamp(text)
    assert x == [2000,1900] and y == [1,2]
    js=javascript('parseJcamp(c.text)',dict(text=text))
    assert (js['x'],js['y']) == (x,y)


@pytest.mark.parametrize('row',['2000 1e400','2000 1+1e400','2000 1 1e400'])
def test_jcamp_overflow_is_rejected_with_real_line_number(row):
    text='##TITLE= contains ##XYDATA=\n$$ ##XYDATA=\n##XYDATA=(XY..XY)\n'+row+'\n##END='
    with pytest.raises(ValueError,match='line 4'):
        read_jcamp(text)
    error=javascript('(()=>{try{parseJcamp(c.text);return null;}catch(e){return e.message;}})()',dict(text=text))
    assert 'line 4' in error


def test_baseline_numpy_integer_null_and_short_duplicate_notes():
    x=np.arange(100,dtype=float);y=.2+.0001*(x-50)**2
    assert np.allclose(preprocess.rubberband_baseline(x,y,np.int64(64)),
                       preprocess.rubberband_baseline(x,y,64))
    py=preprocess.preprocess(x,y,{'baseline':True,'baseline_points':None})
    js=javascript('preprocessSpectrum(c.x,c.y,{baseline:true,baseline_points:null})',dict(x=x.tolist(),y=y.tolist()))
    assert np.allclose(py['y'],js['y']) and py['notes']==js['notes']
    for x in (np.arange(5),np.repeat(np.arange(5),3)):
        y=np.ones(len(x))
        py=preprocess.preprocess(x,y,{'baseline':True})
        js=javascript('preprocessSpectrum(c.x,c.y,{baseline:true})',dict(x=x.tolist(),y=y.tolist()))
        assert py['notes']==js['notes']==['rubberband baseline skipped (<10 points)']
        assert np.array_equal(py['y'],y)


def test_physical_baseline_bins_resolve_sparse_high_wavenumbers():
    x=10000/np.linspace(2.5,25,10000)
    truth=.05+.25*((x-400)/3600)**2
    py=preprocess.rubberband_baseline(x,truth)
    js=javascript('rubberbandBaseline(c.x,c.y)',dict(x=x.tolist(),y=truth.tolist()))
    assert np.allclose(py,js,atol=1e-12)
    assert np.max(abs(py-truth)) < 1e-4
    duplicate=np.repeat(np.arange(12,dtype=float),2)
    py=preprocess.preprocess(duplicate,np.ones(len(duplicate)),{'baseline':True})
    js=javascript('preprocessSpectrum(c.x,c.y,{baseline:true})',dict(x=duplicate.tolist(),y=[1]*len(duplicate)))
    assert py['notes']==js['notes']
    assert '12 baseline points' in py['notes'][0]


def rule_both(rule,peaks,widths=None):
    ok,matched=interpret._rule_matches(rule,peaks,tol=0,widths=widths)
    js=javascript('ruleMatches(c.rule,c.peaks,0,new Set(),new Map(),new Map(c.widths))',
                  dict(rule=rule,peaks=peaks,widths=list((widths or {}).items())))
    assert (js is not None)==ok
    if ok:
        assert js==matched
    return ok,matched


def test_optional_support_cannot_use_excluded_signature():
    peaks=[dict(wavenumber=w,relative=.7) for w in (1700,1600,1500)]
    rule=dict(bands=[[1690,1710]],support=[[1590,1610]],support_optional=True,
              exclude_signature_partner=dict(bands=[[1590,1610],[1490,1510]]))
    ok,matched=rule_both(rule,peaks)
    assert ok and len(matched)==1


def test_null_rule_constraints_do_not_reject_or_crash():
    peaks=[dict(wavenumber=w,relative=.7) for w in (1250,1100)]
    ok,_=rule_both(dict(bands=[[1240,1260],[1090,1110]],broader_than_primary=[1],
                        max_primary_width=None,nh_count=None),peaks,{1250:10,1100:60})
    assert ok


def test_overlapping_exclusion_windows_need_distinct_witnesses():
    rule=dict(bands=[[1690,1710]],exclude_signature=dict(bands=[[1490,1510],[1500,1520]]))
    peaks=[dict(wavenumber=w,relative=.7) for w in (1700,1505)]
    assert rule_both(rule,peaks)[0]
    assert not rule_both(rule,peaks+[dict(wavenumber=1506,relative=.7)])[0]


def test_empty_absorbance_and_dispersion_are_safe():
    y=np.array([]).view(peakfind._RawIntensities)
    y.dispersion=True; y.declared_orientation='transmittance'
    assert preprocess.to_absorbance(y).tolist()==[]
    py=preprocess.preprocess([],y)
    js=javascript('(()=>{const y=[];y.dispersion=true;y.declaredOrientation="transmittance";return [toAbsorbance(y),preprocessSpectrum([],y)];})()',{})
    assert js[0]==[] and py['y'].tolist()==js[1]['y']==[]
    assert py['notes']==js[1]['notes']


def test_overflow_in_third_delimited_column_rejects_whole_row():
    text='1715.2,0.85,1e400\n1700,0.2\n'
    with tempfile.NamedTemporaryFile(mode='w',suffix='.csv') as f:
        f.write(text);f.flush();x,y=peakfind.load_spectrum(f.name)
    js=javascript('parseSpectrum(c.text,"test.csv")',dict(text=text))
    assert x.tolist()==js['x']==[1700] and y.tolist()==js['y']==[.2]


def test_descending_index_three_peak_merge_matches_browser():
    x=np.arange(100,141,dtype=float)
    y=np.full(len(x),.5)
    y[[10,20,30]]=[.7,.8,.9]
    peaks=[dict(index=i,wavenumber=float(x[i]),relative=1,intensity=float(y[i]),prominence=.3) for i in (30,20,10)]
    py=peakfind._merge_split_bands(peaks,x,y,.1)
    js=javascript('mergeSplitBands(c.peaks,c.x,c.y,.1)',dict(peaks=peaks,x=x.tolist(),y=y.tolist()))
    assert len(py)==len(js)==1
    assert py[0]['wavenumber']==js[0]['wavenumber']==122.22
    ascending=peakfind._merge_split_bands(list(reversed(peaks)),x,y,.1)
    js_ascending=javascript('mergeSplitBands(c.peaks,c.x,c.y,.1)',
                            dict(peaks=list(reversed(peaks)),x=x.tolist(),y=y.tolist()))
    assert ascending[0]['wavenumber']==js_ascending[0]['wavenumber']==122.22
    assert py[0]['index']==js[0]['index']


@pytest.mark.parametrize('arg',['-1','nan','inf'])
def test_cli_invalid_prominence_fails_before_loading_file(arg):
    with pytest.raises(SystemExit) as exc:
        cli.main(['analyze','absent.csv','--prominence',arg])
    assert exc.value.code==2
    error=javascript('(()=>{try{findPeaks([1,2],[0,1],"absorbance",0,Number(c.arg));return null;}catch(e){return e.message;}})()',dict(arg=arg))
    assert 'prominence' in error


@pytest.mark.parametrize('arg',['-1','0'])
def test_cli_minerals_limit_must_be_positive(arg):
    with pytest.raises(SystemExit) as exc:
        cli.main(['minerals','absent.csv','--limit',arg])
    assert exc.value.code==2
    assert javascript('(()=>{try{identifyMineral([],undefined,Number(c.arg));return false;}catch(e){return true;}})()',dict(arg=arg))


@pytest.mark.parametrize('mime',['application/octet-stream','application/x-unknown-test'])
def test_server_decodes_non_text_form_fields(mime):
    boundary='ROUND3'
    content='\n'.join(f'{x}, {0.2 if x==1715 else 0.1}' for x in range(1700,1730))
    body=(f'--{boundary}\r\nContent-Disposition: form-data; name="spectrum"; filename="test.csv"\r\n\r\n{content}\r\n'
          f'--{boundary}\r\nContent-Disposition: form-data; name="tolerance"\r\nContent-Type: {mime}\r\n\r\n6\r\n'
          f'--{boundary}\r\nContent-Disposition: form-data; name="baseline"\r\nContent-Type: {mime}\r\n\r\n1\r\n'
          f'--{boundary}--\r\n').encode()
    handler=server.Handler.__new__(server.Handler)
    handler.path='/api/analyze';handler.headers={'Content-Type':f'multipart/form-data; boundary={boundary}','Content-Length':str(len(body))}
    handler.rfile=io.BytesIO(body);handler._json=Mock();handler.log_error=Mock()
    handler.do_POST()
    args=handler._json.call_args.args
    assert len(args)==1 or args[1]==200
    assert any('baseline subtracted' in note for note in args[0]['prep_notes'])
    assert not handler.log_error.called


def test_web_short_result_replaces_old_content_and_reset_clears_notes():
    page=(ROOT/'web/index.html').read_text()
    assert re.search(r'(?m)^\s*\.caution\s*\{[^}]*var\(--warn\)',page)
    script=re.search(r'<script>(.*?)</script>',page,re.S).group(1)
    harness='''
const vm=require('vm'),fs=require('fs'),elements={};
const drawing=new Proxy({}, {get:()=>()=>{},set:()=>true});
global.window={devicePixelRatio:1};
global.document={getElementById:id=>elements[id] || (elements[id]={style:{},textContent:'old',innerHTML:'old',
 addEventListener(){},querySelectorAll(){return [];},getContext(){return drawing;},clientWidth:800})};
vm.runInThisContext(JSON.parse(fs.readFileSync(0,'utf8')));
render({spectrum:[[1715,.2]],prep_notes:['new note'],findings:[],assignments:[],walkthrough:[]});
const result=[elements.walkthrough.innerHTML,elements.findings.innerHTML,elements.assignBody.innerHTML,elements.prepNotes.textContent];
elements.reset.onclick();result.push(elements.prepNotes.textContent);
console.log(JSON.stringify(result));
'''
    result=subprocess.run(['node','-e',harness],input=json.dumps(script),text=True,capture_output=True,check=True)
    result=json.loads(result.stdout)
    assert all('old' not in v for v in result[:3])
    assert result[2:]==['','new note','']
