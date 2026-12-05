package com.voiceguard.repository;

import com.voiceguard.entity.BenchmarkRun;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BenchmarkRunRepository extends JpaRepository<BenchmarkRun, Long> {
    List<BenchmarkRun> findTop10ByOrderByCreatedAtDesc();
}
