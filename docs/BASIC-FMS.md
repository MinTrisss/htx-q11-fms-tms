# Basic FMS trên ứng dụng NocoBase hiện tại

Mã được tích hợp trực tiếp tại `client/pages/fms/`, `server/fms/`, `server/routes/fms.ts`, `server/providers/fms.ts` và `database/main/`. Không cần dự án, runner workspace hoặc plugin thương mại khác để chạy FMS.

## Phạm vi

- Chủ xe, tài xế, hồ sơ cá nhân dùng chung và phương tiện; mã chủ xe/tài xế/mã xe duy nhất, biển số được chuẩn hóa trước khi kiểm tra trùng.
- Phân công tài xế theo khoảng ngày `[bắt đầu, kết thúc)`. Thay tài xế bằng phân công mới có tham chiếu phân công cũ; giữ lịch sử và chặn khoảng chồng lấn trên cùng xe.
- Cấp/gia hạn phù hiệu trong giao dịch. Ngày hết hạn không trước ngày cấp; chỉ một phù hiệu hiện hành qua đường ghi nghiệp vụ, liên kết bản ghi trước và giữ lịch sử.
- Tìm kiếm, sắp xếp và phân trang phía server; lọc trạng thái, chủ xe, phương tiện, phù hiệu hiện hành và hạn phù hiệu. Trang chi tiết xe dẫn tới lịch sử phân công/gia hạn.
- Dashboard tiếng Việt; các danh sách dùng DataTable và thẻ trên màn hình điện thoại. Hồ sơ và bộ chọn ngày dùng thành phần có sẵn của ứng dụng.
- Tệp riêng tư qua File Repository và Drive `local`, tối đa 20 MB/tệp. Tải xuống phải đăng nhập và được xem cả liên kết tệp lẫn hồ sơ liên quan. Không công khai đường dẫn storage.

## Kiến trúc và tương thích

Ứng dụng là NocoBase **3**. Các package có phiên bản độc lập: template `@nocobase/app-template-default@2.0.0-beta.11`, server `5.0.0-beta.15`, client `4.0.0-beta.17`, DB `1.0.0-beta.32`, SQLite driver `0.1.0-beta.6`.

Đã rà soát toàn bộ sáu tệp từ workspace FMS cũ. Giữ lại các quy tắc và giao dịch đã đúng, chuyển sang TypeScript và kiểm thử với package đang cài. Không sử dụng API collection/Workflow của NocoBase 2. Bộ lọc phức hợp dùng Filter AST của NocoBase 3; token DB lấy từ `@nocobase/db`. Migration tệp khai báo rõ `targetKey` và tránh tạo index quan hệ trùng.

Schema FMS giữ các tên collection snake_case của phần cũ, không đổi bảng có sẵn. Bổ sung `fmsFiles`, `fmsAttachments` và `fmsChecks`. Các API nghiệp vụ xác thực, quyết định quyền theo thao tác và gắn policy vào cả repository bên trong giao dịch. Các thao tác ghi JSON dùng receipt `Idempotency-Key` của ứng dụng. Upload tệp là giao dịch riêng, giống hợp đồng File Repository; không có bảo đảm retry upload chính xác một lần.

## Vai trò

| Permission set | Quyền ban đầu                                                                    |
| -------------- | -------------------------------------------------------------------------------- |
| `fms-manager`  | Xem, tạo, sửa, xóa hồ sơ chưa tham chiếu, phân công, gia hạn, tệp và cài đặt FMS |
| `fms-staff`    | Xem, tạo, sửa hồ sơ và đính kèm; không phân công/gia hạn/cài đặt                 |
| `fms-viewer`   | Chỉ xem hồ sơ, lịch sử và tải tệp trong phạm vi được cấp                         |

Các role đã được tạo, có thể chỉnh trong **System settings → Roles and permissions**. Quản trị gán chúng cho từng người tại **Users**. Không có role nghiệp vụ gán toàn cục và không mở rộng `member`; tài khoản root hiện tại tiếp tục sử dụng quyền quản trị sẵn có. Phạm vi các collection là độc lập và chỉnh được trong role editor. Các trường dữ liệu được hỗ trợ là phần do source quản lý.

## Nhắc hạn phù hiệu

- Cấu hình tại `/settings/fms`, mặc định **15 ngày**, **08:00**, **Asia/Ho_Chi_Minh**, kênh nội bộ. Người nhận ban đầu là tài khoản `nocobase` theo yêu cầu của chủ ứng dụng; có thể thay đổi bằng bộ chọn người dùng.
- Schedule chuẩn có key `fms.badge-expiry`; target `app.fms.badge-expiry`. Bản Scheduler đang cài chỉ công khai đăng ký target/definition, không công khai sửa cron khi đang chạy. Vì vậy cron đánh thức mỗi phút và target chỉ thực hiện nghiệp vụ vào phút đã lưu trong cài đặt. Các phút còn lại có trạng thái `skipped` trong lịch sử chuẩn. Đổi giờ có hiệu lực mà không dùng API nội bộ của plugin.
- Xét xe hoạt động và phù hiệu hiện hành trong cả cửa sổ nhắc, **bao gồm ngày hết hạn**. Mỗi phù hiệu/ngưỡng/người nhận chỉ tiếp nhận gửi một lần. Payload và khóa idempotency ổn định để retry sau khi bị gián đoạn; lỗi lưu trong lịch sử để lần kiểm tra sau thử lại.
- `sent` trong lịch sử FMS nghĩa là Notification đã tiếp nhận yêu cầu, không phải khẳng định kênh gửi đã hoàn tất. Theo dõi delivery cuối cùng trong chức năng Notifications chuẩn; hộp thư cá nhân dùng Inbox chuẩn.
- Không chọn người nhận thì chỉ kiểm tra/lưu kết quả, không gửi. Lịch chỉ chạy khi ứng dụng đang hoạt động; môi trường này dùng jobs memory cho một tiến trình. Nếu máy tắt lúc kiểm tra, cửa sổ nhắc được xét lại ở lần chạy tiếp theo, không phát sinh một dịch vụ bên ngoài ứng dụng.
- **Workflow management → Definitions** có sơ đồ và liên kết cấu hình; **Executions**, trang cài đặt FMS và Schedules dẫn tới kết quả thực thi thật.

## Sao lưu và vận hành

Đã dùng SQLite online backup trước migration và kiểm tra `PRAGMA integrity_check = ok`. Tệp ban đầu: `storage/backups/pre-basic-fms-20261211-143954.sqlite`. Không dùng sao chép riêng tệp SQLite khi WAL đang hoạt động.

Khởi động từ thư mục dự án:

```sh
export PATH="$PWD/storage/tooling/node-v24.23.0-darwin-x64/bin:$PWD/storage/tooling/pnpm/node_modules/.bin:$PATH"
pnpm dev
```

Mở URL `Local:` được in ra, giữ phần `/main/`. Dừng bằng Ctrl+C tại terminal khởi động. Không mở thêm một dev server cho cùng dự án. Công cụ được lưu trong `storage/tooling`, không phụ thuộc vào bản Node trong `/tmp`.

Không khôi phục bản backup hoặc chạy `db reset/rollback/repair --force` trên DB thật chỉ để bỏ lỗi. Muốn khôi phục phải dừng đúng ứng dụng, giữ bản sao DB hiện tại và xác định rõ dữ liệu được khôi phục.

## Kiểm thử

Kết quả nghiệm thu ngày 11/12/2026: [báo cáo kiểm thử FMS](FMS-TEST-REPORT.md).

```sh
node --import tsx --test tests/fms/*.test.mjs
pnpm exec vitest run tests/server/fms.test.ts tests/server/authorization-assignment-safety.test.ts tests/client/page-permission-titles.test.ts
node tests/playwright/fms-development.mjs
node tests/playwright/fms-schedule.mjs
```

Hai script Playwright cuối **chạy trên môi trường phát triển thật**: script đầu tạo hồ sơ giả lập mang mã `E2E…`; script sau tạm đổi giờ kiểm tra, quan sát một lần chạy thật, xác nhận inbox chống trùng, xóa đúng thông báo thử và khôi phục cài đặt trong `finally`. Chúng dành cho kiểm thử có kiểm soát, không chạy trong production. Danh sách ID giả lập được lưu tại `output/fms/test-fixtures.json` để dọn đúng dữ liệu thử; ảnh và báo cáo ở `output/fms/`.

Không triển khai ADSUN, nhiên liệu, quãng đường hoặc TMS. Chưa kiểm thử database khác SQLite, đa tiến trình, email/SMS hay triển khai production.

Sau khi dừng dev server, có thể chạy `python3 tests/playwright/fms-cleanup.py` để dọn riêng fixture do script trình duyệt đã theo dõi. Script kiểm tra mã giả lập và quan hệ trước khi xóa; không dùng nó để dọn dữ liệu nghiệp vụ.
