"""makicons: restyle the MacTahoe app icons into macOS-26 style Dark / Clear / Tinted icon themes."""
import os

# one BLAS thread per worker process; parallelism comes from multiprocessing
for _v in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_v, "1")
