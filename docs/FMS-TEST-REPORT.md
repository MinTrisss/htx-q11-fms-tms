# Kết quả tích hợp và kiểm thử Basic FMS

Ngày kiểm tra: **11/12/2026**, múi giờ **Asia/Ho_Chi_Minh**. Thực hiện trong source `/Users/trantri/Documents/Study_space/nocobase`; không tạo ứng dụng mới.

## Kết quả

| Kiểm tra                                                                    | Kết quả                                                                                                                                                           |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rà soát toàn bộ source FMS cũ, đối chiếu phiên bản/API                      | Hoàn tất; tái sử dụng quy tắc và giao dịch, bổ sung tích hợp native                                                                                               |
| Sao lưu trước migration                                                     | SQLite backup tại `storage/backups/pre-basic-fms-20261211-143954.sqlite`; integrity `ok`                                                                          |
| Migration trên DB hiện tại                                                  | Hai migration FMS và một seed chạy thành công; không reset DB hoặc chạy rollback trên DB thật                                                                     |
| Quy tắc và giao dịch SQLite                                                 | **17/17** kiểm thử qua, bao gồm up/down/up trên DB thử nghiệm                                                                                                     |
| API, RBAC, phạm vi bản ghi/tệp, an toàn cấp quyền, nhãn trang và AGENTS.md  | **15/15** kiểm thử qua                                                                                                                                            |
| Bộ chọn ngày, focus, ngôn ngữ và giữ nguyên ngày qua múi giờ                | **10/10** kiểm thử qua                                                                                                                                            |
| TypeScript client và server                                                 | Qua                                                                                                                                                               |
| Lint phần service/API/provider/giao diện và các kiểm thử nghiệp vụ thay đổi | Qua                                                                                                                                                               |
| Configuration và client/server locale validation                            | Qua                                                                                                                                                               |
| Browser trên ứng dụng dev thật                                              | Qua: desktop 1440px; điện thoại 375×667 và 390×844; dark mode; biểu mẫu, footer và sơ đồ workflow                                                                 |
| Scheduler thật                                                              | Lượt chạy lúc **15:12** đã hoàn tất thành công; sau đó khôi phục giờ **08:00**                                                                                    |
| Thông báo nội bộ                                                            | Một thông báo đã đến inbox quản trị; lần chạy sau không gửi trùng                                                                                                 |
| Dọn dữ liệu thử                                                             | Đã xóa đúng hai chủ xe, một tài xế, một xe và một tệp giả lập cùng các dữ liệu FMS liên quan được theo dõi; không xóa dữ liệu khác hoặc native notification audit |
| SQLite sau khi dọn                                                          | integrity `ok`; không còn hồ sơ `E2E…`; giữ cấu hình và ba role FMS                                                                                               |
| Khởi động cuối                                                              | `Local: http://127.0.0.1:13000/main/`                                                                                                                             |

Tổng cộng **42 kiểm thử tự động qua**, ngoài các lượt kiểm tra bằng Chrome và Scheduler trên môi trường dev thật.

## Các thao tác đã kiểm chứng

- Trình duyệt: tạo/sửa chủ xe, reload xác nhận lưu bền; tạo tài xế và xe; chọn chủ xe; phân công tài xế; cấp phù hiệu bằng bộ chọn ngày; tải tệp; mở dashboard, danh sách và cài đặt.
- API: dùng chung hồ sơ chủ xe/tài xế; chuẩn hóa biển số và trả 409 khi trùng; thay tài xế, chặn khoảng chồng lấn; gia hạn và giữ phù hiệu cũ; rollback khi ghi thất bại; chặn xóa hồ sơ đang được tham chiếu; receipt chống gửi lặp thao tác; tìm kiếm/sắp xếp/lọc/phân trang.
- RBAC: Viewer xem nhưng không tạo/gia hạn/cài đặt; Staff tạo hồ sơ nhưng không phân công; Manager mở cài đặt và chạy kiểm tra; Member không có quyền FMS nhận 403; người chưa đăng nhập nhận 401.
- Phạm vi: role bị giới hạn không thấy xe trong danh sách, không mở được URL hồ sơ và không tải được tệp của xe ngoài phạm vi.
- Scheduler/Notification: kiểm tra cửa sổ nhắc và ngày hết hạn; quan sát một cron firing thật với lịch sử chuẩn; xác nhận inbox và chống trùng; xóa đúng thông báo giả lập của quản trị và khôi phục cài đặt trong `finally`.

## Bằng chứng

- Log kiểm thử: `storage/fms-domain-tests.log`, `storage/fms-verification.log`, `storage/fms-date-picker-tests.log`.
- Migration và cấu hình: `storage/fms-migration-result.json`, `storage/fms-final-migration-check.json`.
- Kết quả lịch chạy: `output/fms/schedule-result.json`.
- Ảnh: `output/fms/dashboard-desktop.png`, `dashboard-mobile.png`, `dashboard-dark.png`, `vehicle-detail-desktop.png`, `owners-mobile.png`, `owner-form-mobile.png`, `settings-desktop.png`, `workflow-definition.png`.
- Dọn fixture: `output/fms/cleanup-result.json`; script có kiểm tra mã giả lập và từ chối dọn khi gặp dữ liệu khác.

## Giới hạn và cảnh báo

- Chỉ nghiệm thu **SQLite, một tiến trình dev**, không nghiệm thu production hoặc các database khác.
- Native jobs dùng memory và chỉ chạy khi ứng dụng hoạt động. Schedule đánh thức mỗi phút, chỉ kiểm tra nghiệp vụ vào giờ đã cấu hình; các phút ngoài giờ có lịch sử `skipped`. Đây là cách dùng API công khai của phiên bản Scheduler hiện tại.
- Các cảnh báo sẵn có về Agents `queue.jobs` deprecated, jobs/concurrency memory và vị trí mục File storage vẫn xuất hiện nhưng không chặn FMS. Kiểm thử date-picker có cảnh báo sourcemap của package dev-config, không ảnh hưởng kết quả.
- Không thêm plugin thương mại, ADSUN, nhiên liệu, quãng đường hoặc TMS. Không tự gán các role FMS cho mọi người; quản trị gán cho người dùng cụ thể qua Users.

Xem [hướng dẫn vận hành](BASIC-FMS.md) để biết phạm vi source, role và lệnh chạy.
