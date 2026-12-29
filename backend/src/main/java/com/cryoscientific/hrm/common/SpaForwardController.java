package com.cryoscientific.hrm.common;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * Forwards React Router browser paths (including nested paths like /admin/employees/CSS-001
 * or /admin/departments/123) to index.html so direct page refreshes never show JSON errors.
 * API routes (/api/**) and ADMS device routes (/iclock/**) are never forwarded.
 */
@Controller
public class SpaForwardController {

    @GetMapping({
            "/",
            "/login",
            "/admin",
            "/admin/{p1:[^\\.]*}",
            "/admin/{p1:[^\\.]*}/{p2:[^\\.]*}",
            "/admin/{p1:[^\\.]*}/{p2:[^\\.]*}/{p3:[^\\.]*}",
            "/employee",
            "/employee/{p1:[^\\.]*}",
            "/employee/{p1:[^\\.]*}/{p2:[^\\.]*}"
    })
    public String forward() {
        return "forward:/index.html";
    }
}
