#!/usr/bin/python3 -I
"""Check the current user's password with PAM.

Reads the password from stdin (one line), authenticates against the PAM
service given as argv[1] (default "login", the stack hyprlock uses), and
exits 0 on success, 1 on a rejected password, 2 on any other error.
PAM info/error messages (e.g. faillock notices) are printed to stdout so
the lock screen can show them.
"""
import ctypes
import ctypes.util
import os
import pwd
import sys

PAM_SUCCESS = 0
PAM_PROMPT_ECHO_OFF, PAM_PROMPT_ECHO_ON, PAM_ERROR_MSG, PAM_TEXT_INFO = 1, 2, 3, 4
PAM_AUTH_ERR = 7


class PamMessage(ctypes.Structure):
    _fields_ = [("msg_style", ctypes.c_int), ("msg", ctypes.c_char_p)]


class PamResponse(ctypes.Structure):
    _fields_ = [("resp", ctypes.c_void_p), ("resp_retcode", ctypes.c_int)]


CONV = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_int,
                        ctypes.POINTER(ctypes.POINTER(PamMessage)),
                        ctypes.POINTER(ctypes.POINTER(PamResponse)),
                        ctypes.c_void_p)


class PamConv(ctypes.Structure):
    _fields_ = [("conv", CONV), ("appdata_ptr", ctypes.c_void_p)]


def main():
    service = sys.argv[1] if len(sys.argv) > 1 else "login"
    if not service.replace("-", "").replace("_", "").isalnum():
        return 2
    user = pwd.getpwuid(os.getuid()).pw_name

    data = sys.stdin.buffer.read(4096)
    if data.endswith(b"\n"):
        data = data[:-1]
    if b"\0" in data:
        return 1

    libc = ctypes.CDLL(ctypes.util.find_library("c"))
    libc.calloc.restype = ctypes.c_void_p
    libc.calloc.argtypes = [ctypes.c_size_t, ctypes.c_size_t]
    libc.strdup.restype = ctypes.c_void_p
    libc.strdup.argtypes = [ctypes.c_char_p]
    pam = ctypes.CDLL(ctypes.util.find_library("pam"))
    pam.pam_start.argtypes = [ctypes.c_char_p, ctypes.c_char_p,
                              ctypes.POINTER(PamConv), ctypes.POINTER(ctypes.c_void_p)]
    pam.pam_authenticate.argtypes = [ctypes.c_void_p, ctypes.c_int]
    pam.pam_end.argtypes = [ctypes.c_void_p, ctypes.c_int]
    pam.pam_strerror.argtypes = [ctypes.c_void_p, ctypes.c_int]
    pam.pam_strerror.restype = ctypes.c_char_p

    notes = []

    def conv(n, msgs, resp, _appdata):
        arr = libc.calloc(n, ctypes.sizeof(PamResponse))
        if not arr:
            return 5  # PAM_BUF_ERR
        out = ctypes.cast(arr, ctypes.POINTER(PamResponse))
        for i in range(n):
            m = msgs[i].contents
            if m.msg_style in (PAM_PROMPT_ECHO_OFF, PAM_PROMPT_ECHO_ON):
                out[i].resp = libc.strdup(data)
            elif m.msg and m.msg_style in (PAM_ERROR_MSG, PAM_TEXT_INFO):
                notes.append(m.msg.decode("utf-8", "replace").strip())
            out[i].resp_retcode = 0
        resp[0] = out
        return PAM_SUCCESS

    handle = ctypes.c_void_p()
    cconv = PamConv(CONV(conv), None)
    rc = pam.pam_start(service.encode(), user.encode(), ctypes.byref(cconv), ctypes.byref(handle))
    if rc != PAM_SUCCESS:
        print("PAM unavailable", flush=True)
        return 2
    rc = pam.pam_authenticate(handle, 0)
    pam.pam_end(handle, rc)
    for note in notes:
        if note:
            print(note, flush=True)
    if rc == PAM_SUCCESS:
        return 0
    return 1 if rc == PAM_AUTH_ERR else 2


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        sys.exit(2)
