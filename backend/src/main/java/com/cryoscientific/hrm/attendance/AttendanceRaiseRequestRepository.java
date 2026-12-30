package com.cryoscientific.hrm.attendance;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;

public interface AttendanceRaiseRequestRepository extends MongoRepository<AttendanceRaiseRequest, String> {

    List<AttendanceRaiseRequest> findByInternalEmployeeIdOrderByRaisedAtDesc(String internalEmployeeId);

    List<AttendanceRaiseRequest> findAllByOrderByRaisedAtDesc();

    List<AttendanceRaiseRequest> findByStatusOrderByRaisedAtDesc(AttendanceRaiseRequest.Status status);
}
