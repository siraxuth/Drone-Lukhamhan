// Hold the job for the entire desktop lifetime, including updater process::exit.
use std::{
    io, mem,
    os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle},
    process::Child,
    sync::OnceLock,
};
use windows_sys::Win32::System::JobObjects::*;

static JOB: OnceLock<OwnedHandle> = OnceLock::new();

pub fn attach(child: &Child) -> io::Result<()> {
    // SAFETY: own the newly created handle and keep it live while assigning the child.
    unsafe {
        let raw = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if raw.is_null() {
            return Err(io::Error::last_os_error());
        }
        let job = OwnedHandle::from_raw_handle(raw);
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = mem::zeroed();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        if SetInformationJobObject(
            raw,
            JobObjectExtendedLimitInformation,
            (&info as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
            mem::size_of_val(&info) as u32,
        ) == 0
            || AssignProcessToJobObject(raw, child.as_raw_handle()) == 0
        {
            return Err(io::Error::last_os_error());
        }
        JOB.set(job)
            .map_err(|_| io::Error::other("Studio job already exists"))
    }
}

pub fn terminate() -> io::Result<()> {
    if let Some(job) = JOB.get() {
        // SAFETY: JOB owns this handle until Windows closes the process.
        if unsafe { TerminateJobObject(job.as_raw_handle(), 0) } == 0 {
            return Err(io::Error::last_os_error());
        }
    }
    Ok(())
}
