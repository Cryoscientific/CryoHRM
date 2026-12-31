package com.cryoscientific.hrm.payslip;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;
import java.util.Optional;

public interface PayslipRepository extends MongoRepository<Payslip, String> {

    Optional<Payslip> findByEmployeeIdAndYearAndMonth(String employeeId, int year, int month);

    List<Payslip> findByEmployeeIdOrderByYearDescMonthDesc(String employeeId);

    List<Payslip> findAllByOrderByYearDescMonthDescUpdatedAtDesc();

    List<Payslip> findByYearAndMonthOrderByEmployeeNameAsc(int year, int month);
}
