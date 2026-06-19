package rma.project.rma.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import rma.project.rma.entity.TransactionBatch;

public interface TransactionBatchRepository extends JpaRepository<TransactionBatch, Long> {

}
