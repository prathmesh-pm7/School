"""Native isolated integrity checks for Linux and Windows; no real records."""
import os
import pathlib
import subprocess
import sys
import tempfile

ROOT=pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(prefix="school-integrity-") as tmp:
    root=pathlib.Path(tmp)
    if len(sys.argv)==3:
        students=pathlib.Path(sys.argv[1]).resolve()
        library=pathlib.Path(sys.argv[2]).resolve()
    else:
        students=root/'students'
        library=root/'library'
        for src,exe in [('Students.cpp',students),('Library.cpp',library)]:
            subprocess.run(['g++','-std=c++17','-Wall','-Wextra','-Werror','-pedantic',str(ROOT/src),'-o',str(exe)],check=True)
    def run(exe,where,commands='0\n'):
        return subprocess.run([str(exe)],cwd=where,input=commands,text=True,capture_output=True,timeout=10)
    def mkdir(name):
        p=root/name;p.mkdir();return p
    def record(i):return f'{i} "Fictional Copy {i}" "Demo" 0\n'
    # Full-session lock across two actual program invocations; no stale writes.
    for exe,filename,action,needle in [
       (students,'students.txt','3\ns2\nFictional New\n2\nA\n\n0\n','Student saved.'),
       (library,'books.txt','3\n5\nFictional New\nDemo\n0\n','Book saved.')]:
        directory=mkdir(filename+'-lock-test')
        proc=subprocess.Popen([str(exe)],cwd=directory,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        try:
            prompt=''
            while not prompt.endswith('> '):
                char=proc.stdout.read(1)
                if not char:raise AssertionError('First session exited before menu')
                prompt+=char
            denied=run(exe,directory)
            assert denied.returncode!=0 and 'Records are already open' in denied.stderr
            assert not (directory/filename).exists()
            out,err=proc.communicate(action,timeout=10)
            assert proc.returncode==0 and needle in out,(out,err)
            before=(directory/filename).read_bytes()
            restarted=run(exe,directory,'1\n0\n')
            assert restarted.returncode==0 and 'Fictional New' in restarted.stdout
            assert (directory/filename).read_bytes()==before
            # Crash: the existing lock file remains but the OS releases its handle.
            crash=subprocess.Popen([str(exe)],cwd=directory,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
            prompt=''
            while not prompt.endswith('> '):
                char=crash.stdout.read(1)
                if not char:raise AssertionError('Crash-test session exited before menu')
                prompt+=char
            crash.kill();crash.communicate(timeout=10)
            assert run(exe,directory).returncode==0
        finally:
            if proc.poll() is None:proc.kill();proc.communicate(timeout=10)
    print('PASS exclusive browser-independent native sessions, safe restart and crash lock release')
    def begin(exe,directory):
        proc=subprocess.Popen([str(exe)],cwd=directory,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        prompt=''
        while not prompt.endswith('> '):
            char=proc.stdout.read(1)
            if not char:raise AssertionError('Session exited before menu')
            prompt+=char
        return proc
    # A non-cooperating editor (or old release) can still modify the file.
    # The current supported app must notice the changed bytes before saving.
    for exe,filename,old_contents,new_contents,commands in [
      (students,'students.txt','"demo" "Fictional initial" 1 Z ""\n','"external" "Fictional edited" 2 Z ""\n','3\nnew\nFictional new\n8\nZ\n\n0\n'),
      (library,'books.txt',record(1),record(2),'3\n90\nFictional new\nDemo\n0\n')]:
        for initially_present in (False,True):
            d=mkdir(filename+'-external-'+str(initially_present));target=d/filename
            if initially_present:target.write_text(old_contents)
            ongoing=begin(exe,d)
            target.write_text(new_contents);before=target.read_bytes()
            out,err=ongoing.communicate(commands,timeout=10)
            assert ongoing.returncode==0 and 'Could not save; no changes made.' in out,(out,err)
            assert target.read_bytes()==before
            assert run(exe,d,'1\n0\n').returncode==0
    # POSIX flock is inode-based; if the named lock is replaced externally,
    # the original session must refuse its next write. Windows normally denies
    # renaming the exclusively held lock; verify this or the same safe refusal.
    d=mkdir('lock-path-replaced');original=begin(students,d)
    source=d/'students.txt.lock';renamed=d/'retired-lock'
    try:source.rename(renamed)
    except OSError:
        assert os.name=='nt' and source.exists() and not renamed.exists()
        assert run(students,d).returncode!=0
        out,err=original.communicate('3\nfirst\nFictional first\n8\nZ\n\n0\n',timeout=10)
        assert 'Student saved.' in out,(out,err)
    else:
        other=begin(students,d)
        out,err=other.communicate('3\nsecond\nFictional second\n9\nZ\n\n0\n',timeout=10)
        assert 'Student saved.' in out,(out,err)
        before=(d/'students.txt').read_bytes()
        out,err=original.communicate('3\nfirst\nFictional first\n8\nZ\n\n0\n',timeout=10)
        assert 'Could not save; no changes made.' in out,(out,err)
        assert (d/'students.txt').read_bytes()==before
    print('PASS completed external record edits and replaced-lock sessions cannot overwrite newer saved records')

    # Hardlinked file and hardlinked lock paths are rejected before reading/writing.
    for exe,filename,contents in [(students,'students.txt','"demo" "Fictional marker" 9 Z ""\n'),(library,'books.txt',record(9))]:
        d=mkdir(filename+'-hardlink');outside=d/'fictional-outside.txt';outside.write_text(contents)
        original=outside.read_bytes()
        os.link(outside,d/filename)
        result=run(exe,d,'1\n0\n')
        assert result.returncode!=0, result.stdout
        assert 'Fictional marker' not in result.stdout and 'Fictional Copy 9' not in result.stdout
        assert outside.read_bytes()==original
        (d/filename).unlink()
        (d/(filename+'.lock')).unlink()
        os.link(outside,d/(filename+'.lock'))
        result=run(exe,d);assert result.returncode!=0 and 'session lock is unsafe' in result.stderr
        assert outside.read_bytes()==original and not (d/filename).exists()
    print('PASS hardlinked record and session-lock paths rejected; source files unchanged')
    # Symbolic links (Unix) / directory junctions (Windows) and pre-existing
    # staging paths are unsafe; no target writes.
    d=mkdir('reparse-test');outside=d/'outside';outside.mkdir()
    marker=outside/'record';marker.write_text('fictional marker')
    if os.name=='nt':
        subprocess.run(['cmd.exe','/d','/c','mklink','/J',str(d/'students.txt'),str(outside)],check=True,capture_output=True)
        subprocess.run(['cmd.exe','/d','/c','mklink','/J',str(d/'books.txt.tmpdir'),str(outside)],check=True,capture_output=True)
    else:
        os.symlink(outside,d/'students.txt',target_is_directory=True)
        os.symlink(outside,d/'books.txt.tmpdir',target_is_directory=True)
    assert run(students,d).returncode!=0
    res=run(library,d,'3\n5\nFictional Book\nDemo\n0\n')
    assert 'Could not save; no changes made.' in res.stdout
    assert marker.read_text()=='fictional marker' and not (d/'books.txt').exists()
    print('PASS symbolic link/reparse directory and staging-path safety')
    # Bound existing file bytes, individual rows and records; reject without any edits.
    for name,content in [('too-big',b'x'*1_000_001),('too-long',b'1 "'+b'x'*1024+b'" "Demo" 0\n'),('too-many',''.join(record(i) for i in range(1,1002)).encode())]:
        d=mkdir(name);file=d/'books.txt';file.write_bytes(content)
        res=run(library,d)
        assert res.returncode!=0 and ('limit' in res.stderr or 'exceeds' in res.stderr)
        assert file.read_bytes()==content
    d=mkdir('at-cap');file=d/'books.txt';file.write_text(''.join(record(i) for i in range(1,1001)))
    before=file.read_bytes();res=run(library,d,'3\n1001\n0\n')
    assert 'Demo book record limit reached.' in res.stdout and file.read_bytes()==before
    d=mkdir('student-cap');file=d/'students.txt';file.write_text(''.join(f'"demo{i}" "Fictional {i}" {i} A ""\n' for i in range(1,1001)))
    before=file.read_bytes();res=run(students,d,'3\n0\n')
    assert 'Demo student record limit reached.' in res.stdout and file.read_bytes()==before
    print('PASS byte, row and record limits; exact 1000-record files remain readable and unchanged')
