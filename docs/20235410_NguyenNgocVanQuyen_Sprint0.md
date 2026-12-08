**ĐẠI HỌC BÁCH KHOA HÀ NỘI**

**TRƯỜNG CÔNG NGHỆ THÔNG TIN VÀ TRUYỀN THÔNG**

BÁO CÁO CÁ NHÂN

BÀI TẬP FULLSTACK -- QUẢN LÝ NGƯỜI DÙNG VÀ PHÂN QUYỀN RBAC

Học phần: Công nghệ Web và Dịch vụ trực tuyến (IT4409)

  Thông tin           Nội dung
  ------------------- ------------------------------
  Họ và tên           Nguyễn Ngọc Văn Quyến
  MSSV                20235410
  Lớp / Mã lớp học    \[Lớp\] / \[Mã lớp\]
  Email sinh viên     20235410@sis.hust.edu.vn
  Nhóm BTL (nếu có)   \[Tên nhóm, các thành viên\]
  Giảng viên          \[Tên giảng viên\]
  Ngày nộp            \[dd/mm/yyyy\]

MỤC LỤC

# HƯỚNG DẪN SỬ DỤNG TEMPLATE

Xóa toàn bộ mục "Hướng dẫn sử dụng template" này trước khi nộp.

Cách điền

Giữ nguyên cấu trúc, số thứ tự và tên các mục. Không xóa câu hỏi; trả
lời ngay bên dưới.

Thay mọi chỗ \[ ... \] (nền vàng) bằng thông tin của bạn, rồi bỏ nền
vàng.

Mỗi khung \[ẢNH Sxx\] thay bằng một ảnh chụp màn hình đúng yêu cầu ghi
trong khung; giữ nguyên dòng chú thích "Hình Sxx".

Mỗi khung \[TRẢ LỜI\] thay bằng câu trả lời của bạn.

Sau khi điền xong, cập nhật mục lục: chuột phải vào mục lục → "Update
Field" → "Update entire table".

Nộp file PDF đặt tên MSSV_HoTen_Ex4_RBAC.pdf (ví dụ
20225000_NguyenVanA_Ex4_RBAC.pdf). Độ dài gợi ý 15--30 trang, phần lớn
là ảnh và bảng.

Yêu cầu với ảnh chụp màn hình

Chụp trên bản triển khai online (trừ khi mục ghi rõ chụp ở máy local);
thanh địa chỉ trình duyệt phải hiện rõ URL.

Trong ảnh phải thấy dữ liệu của chính bạn (họ tên, MSSV, email trong
danh sách người dùng hoặc ở header).

Không cắt ảnh quá sát: giữ đủ ngữ cảnh (thanh địa chỉ, tab DevTools đang
mở...).

Che mật khẩu, chuỗi kết nối MongoDB, JWT_SECRET, token đầy đủ (chỉ để lộ
khoảng 10 ký tự đầu).

Quy định về sử dụng AI

Được dùng AI để hỏi lỗi, khái niệm, cú pháp; phải khai báo trung thực ở
mục 9. Khai báo trung thực không bị trừ điểm.

Không dùng AI để viết thay các câu trả lời ở mục 8. Các câu hỏi này yêu
cầu dẫn chứng từ mã nguồn, commit, dữ liệu và bản triển khai của chính
bạn; câu trả lời chung chung, không có dẫn chứng sẽ không được tính
điểm.

Giảng viên sẽ mở link triển khai, đối chiếu commit và chọn ngẫu nhiên
một số câu ở mục 8 để hỏi lại khi vấn đáp. Không giải thích được nội
dung chính mình đã viết → mục tương ứng 0 điểm. Phát hiện sao chép báo
cáo hoặc mã nguồn → 0 điểm toàn bài.

Cách dẫn chứng mã nguồn

Dùng định dạng đường-dẫn-file:dòng, ví dụ
backend/middleware/auth.js:21-27, kèm link GitHub tới đúng commit (mở
file trên GitHub → bấm số dòng → "Copy permalink").

Đoạn mã dán vào báo cáo: tối đa 20 dòng mỗi đoạn, chỉ dán phần đang được
giải thích.

Tiêu chí đánh giá báo cáo

  Tiêu chí                                                       Tỷ trọng
  -------------------------------------------------------------- ----------
  Mục 1, 5: link hoạt động, triển khai đúng, cấu hình an toàn    15%
  Mục 2, 3, 4: trung thực, khớp với mã nguồn và lịch sử commit   15%
  Mục 6, 7: đủ ảnh theo yêu cầu, kết quả kiểm thử khớp thực tế   20%
  Mục 8: phân tích có dẫn chứng cụ thể, thể hiện hiểu biết       40%
  Mục 9, 10: khai báo AI trung thực, tự đánh giá có cơ sở        10%

# 1. Thông tin nộp bài

## 1.1. Đường dẫn

  ----------------------------------------------------------------------------
  Hạng mục                Đường dẫn                    Ghi chú
  ----------------------- ---------------------------- -----------------------
  Repository mã nguồn     \[https://github.com/...\]   Public, hoặc mời tài
  (GitHub/GitLab)                                      khoản giảng viên

  Commit được chấm (hash  \[a1b2c3d...\]               Commit cuối cùng trước
  đầy đủ)                                              hạn nộp

  Frontend (bản online)   \[https://...\]              

  Backend -- Base URL     \[https://.../api/v1\]       

  Postman collection      \[...\]                      Chứa T01--T24
  (file .json trong repo                               
  hoặc link chia sẻ)                                   

  Video demo (không bắt   \[...\]                      
  buộc, ≤ 5 phút)                                      
  ----------------------------------------------------------------------------

## 1.2. Tài khoản để giảng viên kiểm tra trên bản online

Tạo riêng 4 tài khoản cho giảng viên (không dùng mật khẩu cá nhân của
bạn). Không xóa, khóa hay đổi mật khẩu các tài khoản này cho đến khi có
điểm.

  Vai trò        Email                Mật khẩu
  -------------- -------------------- ----------
  super-admin    \[gv.admin@...\]     \[...\]
  user-manager   \[gv.manager@...\]   \[...\]
  auditor        \[gv.auditor@...\]   \[...\]
  member         \[gv.member@...\]    \[...\]

## 1.3. Môi trường

  -----------------------------------------------------------------------
  Thành phần                          Phiên bản / Dịch vụ
  ----------------------------------- -----------------------------------
  Node.js (máy phát triển)            \[ví dụ v22.x\]

  Express / Mongoose (theo            \[ví dụ express 5.x, mongoose 9.x\]
  package.json)                       

  CSDL                                \[ví dụ MongoDB Atlas, cluster M0,
                                      region ...\]

  Nơi chạy Backend                    \[ví dụ Render -- Web Service
                                      Free\]

  Nơi chạy Frontend                   \[ví dụ Netlify / GitHub Pages /
                                      phục vụ chung với Backend\]
  -----------------------------------------------------------------------

# 2. Tổng quan kết quả

## 2.1. Bảng hoàn thành chức năng

Ghi Hoàn thành / Một phần / Chưa làm. Với "Một phần", ghi rõ phần thiếu
trong cột Ghi chú.

  ----------------------------------------------------------------------------------
  \#                Chức năng                    Trạng thái        Ghi chú
  ----------------- ---------------------------- ----------------- -----------------
  1                 Đăng nhập POST /auth/tokens, Chưa triển khai   Chưa có mã nguồn
                    GET /me                                        và kết quả kiểm
                                                                   thử được xác
                                                                   nhận.

  2                 Middleware authenticate,     Chưa triển khai   
                    requirePermission ở mọi                        
                    endpoint                                       

  3                 GET /users: tìm kiếm, lọc    Chưa triển khai   
                    trạng thái, lọc vai trò, sắp                   
                    xếp, phân trang                                

  4                 POST /users (allow-list, mật Chưa triển khai   
                    khẩu mạnh, vai trò mặc định,                   
                    chống leo thang)                               

  5                 PATCH /users/:userId (một    Chưa triển khai   
                    phần, khóa/mở khóa, BR-03,                     
                    BR-04)                                         

  6                 DELETE /users/:userId (xóa   Chưa triển khai   
                    mềm)                                           

  7                 Gán / gỡ vai trò             Chưa triển khai   
                    (idempotent, chống leo                         
                    thang)                                         

  8                 CRUD vai trò, thay bộ quyền, Chưa triển khai   
                    BR-05, BR-06                                   

  9                 GET /permissions, GET        Chưa triển khai   
                    /roles/:roleId/permissions                     

  10                Định dạng lỗi thống nhất,    Chưa triển khai   
                    đúng mã trạng thái                             

  11                Frontend: đăng nhập, Axios   Chưa triển khai   
                    interceptor, xử lý 401 tập                     
                    trung                                          

  12                Frontend: hiển thị theo      Chưa triển khai   
                    quyền (tab, nút)                               

  13                Frontend: trang Người dùng,  Chưa triển khai   
                    modal Thêm/Sửa, modal Gán                      
                    vai trò                                        

  14                Frontend: trang Vai trò,     Chưa triển khai   
                    modal Vai trò                                  

  15                Responsive (màn hình \<      Chưa triển khai   
                    768px)                                         

  16                Triển khai online            Chưa triển khai   
                    (Frontend + Backend + CSDL)                    

  17                Phần mở rộng: \[tên chức     Chưa triển khai   Chưa xác định
                    năng\]                                         chức năng mở
                                                                   rộng.
  ----------------------------------------------------------------------------------

## 2.2. Tóm tắt (5--8 câu)

  -----------------------------------------------------------------------
  Tóm tắt Sprint 0`<br>`{=html}Sprint 0 tập trung xác lập phạm vi bài tập
  Fullstack RBAC và thống nhất định hướng triển khai theo đặc tả
  IT4409.`<br>`{=html}Đã xác định mục tiêu kiến trúc gồm frontend React
  18 sử dụng CDN, Axios giao tiếp HTTP, backend Node.js với Express 5 và
  MongoDB Atlas thông qua Mongoose.`<br>`{=html}Hợp đồng tích hợp mục
  tiêu sử dụng JWT Bearer để xác thực và kiểm tra phân quyền theo
  permission ở backend; quyền hiệu lực được xác định từ các vai trò của
  người dùng.`<br>`{=html}Đã xác định cấu trúc thư mục mục tiêu và các
  nhóm thành phần cần có để phối hợp Backend, Frontend và báo
  cáo/QA.`<br>`{=html}Chưa có repository được kiểm tra trong phạm vi công
  việc này, vì vậy chưa thể xác nhận mã nguồn, commit, môi trường chạy,
  triển khai online hoặc kết quả kiểm thử.`<br>`{=html}Do đó, các chức
  năng đăng nhập, CRUD người dùng/vai trò, gán quyền và kiểm thử tích hợp
  đều được ghi nhận là chưa triển khai; không suy diễn trạng thái hoàn
  thành từ thiết kế.`<br>`{=html}Trạng thái Sprint 0: Hoàn thành --- xác
  định phạm vi, kiến trúc và cấu trúc mục tiêu. Đang triển khai: Chưa có
  hạng mục code/kiểm thử nào được xác nhận đang thực hiện. Chưa triển
  khai: Các chức năng sản phẩm và triển khai online.`<br>`{=html}Phân
  công phối hợp`<br>`{=html}
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

  -----------------------------------------------------------------------
  Vai trò                             Phân công
  ----------------------------------- -----------------------------------
  Backend                             AI-1 hỗ trợ thiết kế và rà soát
                                      Backend; sinh viên thực hiện code.

  Frontend                            AI-2 hỗ trợ thiết kế và rà soát
                                      Frontend; sinh viên thực hiện code.

  Báo cáo/QA                          AI-3 hỗ trợ template, checklist và
                                      đối chiếu; sinh viên xác nhận kết
                                      quả.
  -----------------------------------------------------------------------

# 3. Quá trình phát triển

## 3.1. Nhật ký thực hiện

Ghi theo thực tế, tối thiểu 6 dòng. Cột "Commit" ghi hash ngắn (7 ký tự)
của commit kết thúc công việc đó.

  Ngày        Công việc                            Thời gian (giờ)   Commit    Khó khăn gặp phải
  ----------- ------------------------------------ ----------------- --------- -------------------
  \[dd/mm\]   \[Khởi tạo project, models, seed\]   \[...\]           \[...\]   \[...\]
  \[dd/mm\]   \[...\]                              \[...\]           \[...\]   \[...\]
  \[dd/mm\]   \[...\]                              \[...\]           \[...\]   \[...\]
  \[dd/mm\]   \[...\]                              \[...\]           \[...\]   \[...\]
  \[dd/mm\]   \[...\]                              \[...\]           \[...\]   \[...\]
  \[dd/mm\]   \[...\]                              \[...\]           \[...\]   \[...\]
              Tổng thời gian                       \[...\]                     

## 3.2. Lịch sử commit

Dán kết quả lệnh dưới đây (tối thiểu 10 commit có nội dung, thông điệp
commit viết rõ ràng):

git log --oneline --date=short --pretty=format:"%h %ad %s"

\[dán kết quả tại đây\]

Repository chỉ có 1--2 commit lớn ở sát hạn nộp sẽ được giảng viên kiểm
tra kỹ hơn khi vấn đáp.

## 3.3. Cấu trúc thư mục thực tế

Dán cây thư mục của repository (không gồm node_modules), ví dụ bằng lệnh
tree -I node_modules hoặc tự gõ:

CẤU TRÚC MỤC TIÊU THEO ĐẶC TẢ (DỰ KIẾN --- CHƯA ĐỐI CHIẾU REPOSITORY
THỰC TẾ) rbac-app/ ├── backend/ │ ├── .env \# cấu hình local; không
commit │ ├── server.js \# Express app, CORS, routes, error handler │ ├──
seed.js \# seed Permission/Role/User mẫu │ ├── models/ \# Permission.js,
Role.js, User.js │ ├── middleware/ \# auth.js: authenticate,
requirePermission │ ├── routes/ \# auth.js, users.js, roles.js,
permissions.js │ └── utils/ \# http.js, rbac.js └── frontend/ └──
index.html \# React 18 CDN, Axios CDN, Babel; component UI Lưu ý: Đây là
cấu trúc đích tham chiếu từ hướng dẫn bài tập, không phải cây thư mục đã
xác minh.

# 4. Kiến trúc và thiết kế đã hiện thực

## 4.1. Sơ đồ triển khai

Tự vẽ (giấy, draw.io, Excalidraw...) sơ đồ gồm: trình duyệt, nơi chạy
Frontend, nơi chạy Backend, MongoDB Atlas; ghi tên miền thật, giao thức,
và chiều của request/response. Đánh dấu chỗ xảy ra preflight CORS.

Kiến trúc mục tiêu Sprint 0 (chưa xác nhận hiện thực/deploy): •
Frontend: React 18 qua CDN; Axios gửi HTTP request tới Backend. •
Backend: Node.js + Express 5; Mongoose làm lớp ODM kết nối MongoDB
Atlas. • Xác thực: JWT access token gửi trong header Authorization:
Bearer `<token>`{=html}. • Phân quyền: permission-based authorization;
Backend kiểm tra permission tại endpoint, không dựa vào tên role do
client gửi. • Luồng dữ liệu dự kiến: Trình duyệt → Frontend → Axios/HTTP
→ Backend → Mongoose → MongoDB Atlas; response đi ngược về trình duyệt.
CORS preflight OPTIONS phát sinh khi request cross-origin cần preflight.
Chưa có bằng chứng triển khai online hoặc tên miền thực; giữ nguyên
khung \[ẢNH S00\] để sinh viên tự bổ sung sơ đồ triển khai sau này.

  -----------------------------------------------------------------------
  DÁN ẢNH S00 TẠI ĐÂY`<br>`{=html}Sơ đồ triển khai do bạn tự vẽ, có tên
  miền thật của bạn.
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S00. Sơ đồ triển khai do bạn tự vẽ, có tên miền thật của bạn.

## 4.2. Khác biệt so với đề bài

Liệt kê mọi chỗ bạn làm khác đặc tả (tên trường, URI, mã lỗi, cấu trúc
response, thư viện...). Nếu không có khác biệt, ghi "Không có".

  \#   Đặc tả trong đề   Bạn đã làm   Lý do
  ---- ----------------- ------------ ---------
  1    \[...\]           \[...\]      \[...\]
  2    \[...\]           \[...\]      \[...\]

## 4.3. Bản đồ endpoint → mã nguồn

Mỗi endpoint ghi vị trí route handler (file:dòng) trong commit được
chấm.

  Endpoint                              Vị trí trong mã nguồn            Permission kiểm tra
  ------------------------------------- -------------------------------- ---------------------
  POST /auth/tokens                     \[backend/routes/auth.js:...\]   công khai
  GET /me                               \[...\]                          đã đăng nhập
  GET /users                            \[...\]                          \[...\]
  POST /users                           \[...\]                          \[...\]
  PATCH /users/:userId                  \[...\]                          \[...\]
  DELETE /users/:userId                 \[...\]                          \[...\]
  PUT /users/:userId/roles/:roleId      \[...\]                          \[...\]
  DELETE /users/:userId/roles/:roleId   \[...\]                          \[...\]
  POST /roles                           \[...\]                          \[...\]
  PUT /roles/:roleId/permissions        \[...\]                          \[...\]
  DELETE /roles/:roleId                 \[...\]                          \[...\]

# 5. Triển khai online

## 5.1. Lựa chọn nền tảng

  -----------------------------------------------------------------------
  Bạn chọn nền tảng nào cho Backend, Frontend, CSDL? Vì sao? Gói miễn phí
  của nền tảng đó có giới hạn gì ảnh hưởng tới ứng dụng (ví dụ tự tắt khi
  không có truy cập, giới hạn giờ chạy, dung lượng)? Bạn đã xử lý hoặc
  chấp nhận giới hạn đó thế nào?`<br>`{=html}Trả
  lời:`<br>`{=html}`<br>`{=html}`<br>`{=html}
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

## 5.2. Biến môi trường trên host

Chỉ ghi tên và mục đích, tuyệt đối không ghi giá trị.

  Tên biến       Mục đích   Giá trị ở local khác ở host thế nào?
  -------------- ---------- --------------------------------------
  MONGODB_URI    \[...\]    \[...\]
  JWT_SECRET     \[...\]    \[...\]
  CORS_ORIGINS   \[...\]    \[...\]
  \[...\]        \[...\]    \[...\]

## 5.3. Các bước triển khai

Ghi lại các bước bạn đã thực sự làm, đủ để một bạn khác làm lại được
(build command, start command, cấu hình Network Access của MongoDB
Atlas, cách Frontend biết URL Backend...).

  Trả lời:`<br>`{=html}`<br>`{=html}`<br>`{=html}
  -------------------------------------------------

  -----------------------------------------------------------------------
  DÁN ẢNH S01 TẠI ĐÂY`<br>`{=html}Trang quản lý dịch vụ Backend trên
  host: trạng thái đang chạy, lần deploy gần nhất (thấy commit hash). Che
  các giá trị bí mật.
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S01. Trang quản lý dịch vụ Backend trên host: trạng thái đang
> chạy, lần deploy gần nhất (thấy commit hash). Che các giá trị bí mật.

  -----------------------------------------------------------------------
  DÁN ẢNH S02 TẠI ĐÂY`<br>`{=html}MongoDB Atlas: cấu hình Network Access
  và collection users (thấy passwordHash đã băm và roles là mảng
  ObjectId; che bớt hash).
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S02. MongoDB Atlas: cấu hình Network Access và collection users
> (thấy passwordHash đã băm và roles là mảng ObjectId; che bớt hash).

## 5.4. Sự cố khi triển khai

Mô tả ít nhất một sự cố thật bạn gặp khi đưa lên host (chạy ở local được
nhưng lên host thì lỗi).

  Hạng mục                                                    Nội dung
  ----------------------------------------------------------- ----------
  Triệu chứng (thông báo lỗi nguyên văn)                      \[...\]
  Cách bạn tìm nguyên nhân (log host, DevTools, Postman...)   \[...\]
  Nguyên nhân gốc                                             \[...\]
  Cách sửa (commit hoặc thay đổi cấu hình)                    \[...\]

## 5.5. Số liệu đo trên bản online

Đo bằng DevTools → tab Network (bật "Disable cache"). Ghi kết quả thật
kèm thời điểm đo.

  -------------------------------------------------------------------------
  Phép đo                   Kết quả                 Thời điểm đo
  ------------------------- ----------------------- -----------------------
  Request đầu tiên sau khi  \[... giây\]            \[...\]
  server không có truy cập                          
  \> 15 phút (nếu host có                           
  cơ chế tự tắt)                                    

  POST /auth/tokens (server \[... ms\]              \[...\]
  đang chạy)                                        

  GET                       \[... ms, ... KB\]      \[...\]
  /users?page=1&limit=10 --                         
  thời gian và kích thước                           
  response                                          

  GET                       \[... ms, ... KB\]      \[...\]
  /users?page=1&limit=100                           
  -- thời gian và kích                              
  thước response                                    

  Số request OPTIONS        \[...\]                 \[...\]
  (preflight) khi mở trang                          
  Người dùng rồi khóa 1                             
  người dùng                                        
  -------------------------------------------------------------------------

  -----------------------------------------------------------------------
  Nhận xét ngắn về các số liệu trên: vì sao limit=100 chậm/nặng hơn
  limit=10 bao nhiêu? Preflight xuất hiện ở những request nào và vì
  sao?`<br>`{=html}Trả lời:`<br>`{=html}`<br>`{=html}`<br>`{=html}
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

# 6. Minh họa kết quả

Mỗi ảnh chụp trên bản online, thấy thanh địa chỉ. Dưới mỗi ảnh viết 1--2
câu mô tả điều ảnh chứng minh.

## 6.1. Xác thực

  -----------------------------------------------------------------------
  DÁN ẢNH S03 TẠI ĐÂY`<br>`{=html}Màn hình đăng nhập hiển thị lỗi khi
  nhập sai mật khẩu, DevTools mở tab Network thấy request POST
  /auth/tokens trả 401.
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S03. Màn hình đăng nhập hiển thị lỗi khi nhập sai mật khẩu,
> DevTools mở tab Network thấy request POST /auth/tokens trả 401.

  -----------------------------------------------------------------------
  DÁN ẢNH S04 TẠI ĐÂY`<br>`{=html}Đăng nhập thành công bằng tài khoản của
  bạn (super-admin): header hiển thị họ tên, email, vai trò của bạn.
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S04. Đăng nhập thành công bằng tài khoản của bạn (super-admin):
> header hiển thị họ tên, email, vai trò của bạn.

## 6.2. Hiển thị theo quyền

  -----------------------------------------------------------------------
  DÁN ẢNH S05 TẠI ĐÂY`<br>`{=html}Cùng trang Người dùng khi đăng nhập
  bằng user-manager: không có nút Xóa, có nút Vai trò; dòng của chính
  người đó có nút Khóa bị vô hiệu.
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S05. Cùng trang Người dùng khi đăng nhập bằng user-manager: không
> có nút Xóa, có nút Vai trò; dòng của chính người đó có nút Khóa bị vô
> hiệu.

  -----------------------------------------------------------------------
  DÁN ẢNH S06 TẠI ĐÂY`<br>`{=html}Đăng nhập bằng member: chỉ có tab "Hồ
  sơ của tôi", danh sách quyền hiệu lực trống.
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S06. Đăng nhập bằng member: chỉ có tab "Hồ sơ của tôi", danh sách
> quyền hiệu lực trống.

## 6.3. Quản lý người dùng

  -----------------------------------------------------------------------
  DÁN ẢNH S07 TẠI ĐÂY`<br>`{=html}Danh sách người dùng có dữ liệu tối
  thiểu (bạn ở đầu danh sách, thành viên nhóm, các bạn xung quanh), đang
  lọc hoặc tìm kiếm, thấy thông tin phân trang.
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S07. Danh sách người dùng có dữ liệu tối thiểu (bạn ở đầu danh
> sách, thành viên nhóm, các bạn xung quanh), đang lọc hoặc tìm kiếm,
> thấy thông tin phân trang.

  -----------------------------------------------------------------------
  DÁN ẢNH S08 TẠI ĐÂY`<br>`{=html}Modal Thêm người dùng hiển thị lỗi
  validation dưới từng ô; và lỗi trùng email trả về từ server hiển thị
  dưới ô Email.
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S08. Modal Thêm người dùng hiển thị lỗi validation dưới từng ô;
> và lỗi trùng email trả về từ server hiển thị dưới ô Email.

  -----------------------------------------------------------------------
  DÁN ẢNH S09 TẠI ĐÂY`<br>`{=html}Modal Gán vai trò: vai trò vượt quyền
  bị vô hiệu kèm ghi chú; sau khi lưu, badge vai trò trong bảng được cập
  nhật.
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S09. Modal Gán vai trò: vai trò vượt quyền bị vô hiệu kèm ghi
> chú; sau khi lưu, badge vai trò trong bảng được cập nhật.

## 6.4. Quản lý vai trò

  -----------------------------------------------------------------------
  DÁN ẢNH S10 TẠI ĐÂY`<br>`{=html}Trang Vai trò: vai trò tự tạo của bạn,
  cột số quyền và số người dùng; modal sửa với checkbox quyền nhóm theo
  resource.
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S10. Trang Vai trò: vai trò tự tạo của bạn, cột số quyền và số
> người dùng; modal sửa với checkbox quyền nhóm theo resource.

  -----------------------------------------------------------------------
  DÁN ẢNH S11 TẠI ĐÂY`<br>`{=html}Thông báo lỗi khi xóa vai trò đang được
  gán (409 ROLE_IN_USE), DevTools thấy response body của lỗi.
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S11. Thông báo lỗi khi xóa vai trò đang được gán (409
> ROLE_IN_USE), DevTools thấy response body của lỗi.

## 6.5. Kỹ thuật

  -----------------------------------------------------------------------
  DÁN ẢNH S12 TẠI ĐÂY`<br>`{=html}DevTools → Network: một request PATCH
  hoặc DELETE trên bản online, thấy request preflight OPTIONS và các
  header Access-Control-Allow-\* trong response của nó.
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S12. DevTools → Network: một request PATCH hoặc DELETE trên bản
> online, thấy request preflight OPTIONS và các header
> Access-Control-Allow-\* trong response của nó.

  -----------------------------------------------------------------------
  DÁN ẢNH S13 TẠI ĐÂY`<br>`{=html}DevTools → Network: chi tiết một
  request bất kỳ thấy header Authorization: Bearer ... (che phần lớn
  token).
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S13. DevTools → Network: chi tiết một request bất kỳ thấy header
> Authorization: Bearer ... (che phần lớn token).

  -----------------------------------------------------------------------
  DÁN ẢNH S14 TẠI ĐÂY`<br>`{=html}Giao diện trên màn hình điện thoại
  (thiết bị thật hoặc chế độ giả lập thiết bị của DevTools).
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S14. Giao diện trên màn hình điện thoại (thiết bị thật hoặc chế
> độ giả lập thiết bị của DevTools).

# 7. Kiểm thử

## 7.1. Kết quả Postman T01--T24 trên bản online

Chạy toàn bộ collection bằng "Collection Runner" với baseUrl là Backend
online.

  -----------------------------------------------------------------------
  DÁN ẢNH S15 TẠI ĐÂY`<br>`{=html}Kết quả Collection Runner: thấy URL của
  bản online, số test đạt/không đạt.
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S15. Kết quả Collection Runner: thấy URL của bản online, số test
> đạt/không đạt.

  \#    Kỳ vọng (theo đề)                            Kết quả thực tế (mã + error.code)   Đạt?
  ----- -------------------------------------------- ----------------------------------- ---------
  T01   401 UNAUTHENTICATED                          \[...\]                             \[...\]
  T02   403 FORBIDDEN                                \[...\]                             \[...\]
  T03   200, meta đúng                               \[...\]                             \[...\]
  T04   200, chỉ bản ghi khớp                        \[...\]                             \[...\]
  T05   400 INVALID_QUERY_PARAMETER                  \[...\]                             \[...\]
  T06   201, có Location, không có passwordHash      \[...\]                             \[...\]
  T07   409 EMAIL_ALREADY_EXISTS                     \[...\]                             \[...\]
  T08   400, WEAK_PASSWORD                           \[...\]                             \[...\]
  T09   403 PRIVILEGE_ESCALATION                     \[...\]                             \[...\]
  T10   200, các trường khác giữ nguyên              \[...\]                             \[...\]
  T11   400 FIELD_NOT_ALLOWED                        \[...\]                             \[...\]
  T12   403 SELF_ACTION_FORBIDDEN                    \[...\]                             \[...\]
  T13   204, 204, không trùng                        \[...\]                             \[...\]
  T14   403 PRIVILEGE_ESCALATION                     \[...\]                             \[...\]
  T15   403 ngay sau khi gỡ vai trò                  \[...\]                             \[...\]
  T16   403 FORBIDDEN                                \[...\]                             \[...\]
  T17   204; GET → 404; đăng nhập → 401              \[...\]                             \[...\]
  T18   404 USER_NOT_FOUND                           \[...\]                             \[...\]
  T19   409 ROLE_CODE_EXISTS                         \[...\]                             \[...\]
  T20   409 SYSTEM_ROLE_PROTECTED                    \[...\]                             \[...\]
  T21   409 ROLE_IN_USE                              \[...\]                             \[...\]
  T22   400 PERMISSION_NOT_FOUND                     \[...\]                             \[...\]
  T23   403 (header X-User-Role không có tác dụng)   \[...\]                             \[...\]
  T24   400 MALFORMED_JSON                           \[...\]                             \[...\]

## 7.2. Các test chưa đạt

Với mỗi test chưa đạt: nguyên nhân bạn xác định được và hướng sửa. Nếu
đạt hết, ghi "Đạt toàn bộ".

  Trả lời:`<br>`{=html}`<br>`{=html}`<br>`{=html}
  -------------------------------------------------

## 7.3. Kiểm thử bảo mật thủ công

Thực hiện trên bản online, đăng nhập bằng tài khoản member, mở DevTools
→ Console và gọi trực tiếp:

const token = sessionStorage.getItem("rbac_token"); // đổi theo cách bạn
lưu token

const res = await fetch("`<BACKEND_URL>`{=html}/api/v1/users", {

method: "POST",

headers: { "Content-Type": "application/json", Authorization:
`Bearer ${token}` },

body: JSON.stringify({ email: "hack@x.vn", fullName: "Hack", password:
"Hack@2026", roleIds: \[\] }),

});

console.log(res.status, await res.json());

  DÁN ẢNH S16 TẠI ĐÂY`<br>`{=html}Console hiển thị kết quả lệnh trên.
  ---------------------------------------------------------------------

> Hình S16. Console hiển thị kết quả lệnh trên.

  -----------------------------------------------------------------------
  Kết quả có đúng như mong đợi không? Thí nghiệm này chứng minh điều gì
  về vai trò của việc ẩn nút trên giao diện?`<br>`{=html}Trả
  lời:`<br>`{=html}`<br>`{=html}`<br>`{=html}
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

# 8. Phân tích và giải thích

Mỗi câu yêu cầu dẫn chứng từ sản phẩm của bạn (file:dòng + permalink,
commit hash, ảnh, số liệu thật). Câu trả lời đúng lý thuyết nhưng không
có dẫn chứng tối đa được 1/3 số điểm của câu. Viết bằng lời của bạn,
không cần dài.

## Câu 1. Lần theo một request qua mã nguồn của bạn

Đăng nhập bằng user-manager và gán vai trò auditor cho một người dùng
(bằng giao diện hoặc Postman). Liệt kê theo đúng thứ tự những
hàm/middleware trong mã nguồn của bạn mà request PUT
/users/:userId/roles/:roleId đi qua, từ lúc vào server tới lúc trả
response:

  -----------------------------------------------------------------------
  Thứ tự            Hàm / middleware  Vị trí            Việc nó làm với
                                      (file:dòng)       request này
  ----------------- ----------------- ----------------- -----------------
  1                 \[...\]           \[...\]           \[...\]

  2                 \[...\]           \[...\]           \[...\]

  3                 \[...\]           \[...\]           \[...\]

  ...                                                   
  -----------------------------------------------------------------------

Tạm thêm một dòng console.log in ra req.permissions ngay trước khi kiểm
tra quyền, gọi lại request, chụp log (local hoặc log trên host), rồi xóa
dòng log đó.

  -----------------------------------------------------------------------
  DÁN ẢNH S17 TẠI ĐÂY`<br>`{=html}Log hiển thị nội dung req.permissions
  của user-manager.
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S17. Log hiển thị nội dung req.permissions của user-manager.

  -----------------------------------------------------------------------
  Nếu thay auditor bằng super-admin, request dừng ở bước nào trong bảng
  trên, trả về mã gì, vì sao?`<br>`{=html}Trả
  lời:`<br>`{=html}`<br>`{=html}`<br>`{=html}
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

## Câu 2. Thí nghiệm "phá" code

Chọn một trong hai thí nghiệm, làm trên máy local, ghi kết quả rồi khôi
phục code:

(a) Tạm xóa requirePermission("users:delete") khỏi route DELETE
    /users/:userId, dùng token user-manager xóa một người dùng.

(b) Tạm bỏ hàm thoát ký tự đặc biệt khi đưa q vào \$regex, gọi GET
    /users?q=(((.

  -----------------------------------------------------------------------
  DÁN ẢNH S18 TẠI ĐÂY`<br>`{=html}Kết quả request khi code bị "phá" và
  sau khi khôi phục.
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S18. Kết quả request khi code bị "phá" và sau khi khôi phục.

  -----------------------------------------------------------------------
  Bạn đã sửa dòng nào (file:dòng)? Kết quả quan sát được là gì? Trong hệ
  thống thật, lỗ hổng này gây hậu quả gì? Có test case nào ở mục 7 phát
  hiện được lỗi này không?`<br>`{=html}Trả
  lời:`<br>`{=html}`<br>`{=html}`<br>`{=html}
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

## Câu 3. Đoạn mã khó nhất bạn đã viết

Dán đoạn mã (≤ 20 dòng) mà bạn mất nhiều thời gian nhất, kèm permalink.

\[dán đoạn mã\]

  -----------------------------------------------------------------------
  \(1\) Giải thích từng dòng hoặc từng khối bằng lời của bạn. (2) Phiên
  bản đầu tiên bạn viết sai ở đâu, bạn phát hiện ra bằng cách nào? (3)
  Commit sửa là commit nào?`<br>`{=html}Trả
  lời:`<br>`{=html}`<br>`{=html}`<br>`{=html}
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

## Câu 4. 401 hay 403 trong code của bạn

  -----------------------------------------------------------------------
  Liệt kê mọi vị trí trong Backend của bạn trả 401 và trả 403 (file:dòng,
  mã error.code). Chọn một cặp tình huống dễ nhầm, giải thích vì sao bạn
  chọn mã đó. Frontend của bạn xử lý 401 và 403 khác nhau thế nào
  (file:dòng)?`<br>`{=html}Trả
  lời:`<br>`{=html}`<br>`{=html}`<br>`{=html}
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

## Câu 5. Thu hồi quyền có hiệu lực ngay

Trên bản online: mở hai trình duyệt (hoặc một cửa sổ ẩn danh). Cửa sổ A
đăng nhập user-manager, cửa sổ B đăng nhập super-admin. B gỡ vai trò
user-manager của A. A thao tác tiếp mà không đăng nhập lại.

  -----------------------------------------------------------------------
  DÁN ẢNH S19 TẠI ĐÂY`<br>`{=html}Hai cửa sổ cạnh nhau: B vừa gỡ vai trò,
  A nhận lỗi ở thao tác kế tiếp (thấy mã lỗi trong Network).
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

> Hình S19. Hai cửa sổ cạnh nhau: B vừa gỡ vai trò, A nhận lỗi ở thao
> tác kế tiếp (thấy mã lỗi trong Network).

  -----------------------------------------------------------------------
  Dòng code nào trong Backend của bạn khiến điều này xảy ra (file:dòng)?
  Nếu bạn lưu danh sách quyền trong JWT, kết quả thí nghiệm sẽ khác thế
  nào? Giao diện của A phản ứng ra sao sau lỗi đó (có tải lại /me
  không)?`<br>`{=html}Trả lời:`<br>`{=html}`<br>`{=html}`<br>`{=html}
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

## Câu 6. Một lỗi thật bạn đã gặp và sửa

Chọn lỗi khó nhất trong quá trình làm bài (không trùng với sự cố ở mục
5.4).

  Hạng mục                                          Nội dung
  ------------------------------------------------- ----------
  Triệu chứng (thông báo lỗi nguyên văn hoặc ảnh)   \[...\]
  Các giả thuyết bạn đã thử, theo thứ tự            \[...\]
  Công cụ dùng để chẩn đoán                         \[...\]
  Nguyên nhân gốc                                   \[...\]
  Commit sửa (hash + permalink)                     \[...\]
  Điều bạn rút ra                                   \[...\]

## Câu 7. Một quyết định thiết kế của bạn

Chọn một quyết định bạn đã cân nhắc giữa các phương án, ví dụ: lưu token
ở sessionStorage hay localStorage; Frontend phục vụ chung với Backend
hay tách riêng; gán vai trò bằng nhiều request song song hay tuần tự;
phân trang offset hay cursor; lưu roles trong User hay dùng collection
trung gian.

  -----------------------------------------------------------------------
  Các phương án bạn cân nhắc; phương án bạn chọn và chỗ thể hiện trong
  code (file:dòng); đánh đổi (bạn được gì, mất gì); trong tình huống nào
  bạn sẽ đổi sang phương án khác.`<br>`{=html}Trả
  lời:`<br>`{=html}`<br>`{=html}`<br>`{=html}
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

## Câu 8. CORS trên bản triển khai của bạn

  -----------------------------------------------------------------------
  \(1\) Origin thật của Frontend là gì? Cấu hình CORS của Backend trên
  host đang cho phép những origin nào (dán giá trị CORS_ORIGINS, đây
  không phải bí mật)? (2) Dán nguyên văn các header Access-Control-\*
  trong response preflight bạn chụp ở ảnh S12 và giải thích từng header.
  (3) Thử gọi API của bạn từ Console của một trang web khác (ví dụ
  https://example.com): kết quả là gì, vì sao, và vì sao Postman lại gọi
  được bình thường?`<br>`{=html}Trả
  lời:`<br>`{=html}`<br>`{=html}`<br>`{=html}
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

## Câu 9. Mở rộng yêu cầu (không cần viết code)

Giả sử có yêu cầu mới: "Mỗi khoa có quản lý riêng; quản lý khoa chỉ được
xem, sửa, gán vai trò cho người dùng thuộc khoa mình."

  -----------------------------------------------------------------------
  Trong mã nguồn hiện tại của bạn, những file/hàm nào phải sửa, sửa thế
  nào (mô tả)? Cần thêm trường dữ liệu, endpoint hoặc permission nào? Quy
  tắc chống leo thang đặc quyền cần thay đổi gì? Có rủi ro bảo mật mới
  nào?`<br>`{=html}Trả lời:`<br>`{=html}`<br>`{=html}`<br>`{=html}
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

## Câu 10. Hạn chế và hướng cải thiện

  -----------------------------------------------------------------------
  Nêu ít nhất 3 hạn chế cụ thể của sản phẩm hiện tại (chức năng, bảo mật,
  hiệu năng, trải nghiệm), mỗi hạn chế kèm cách bạn sẽ khắc phục nếu có
  thêm một tuần.`<br>`{=html}Trả
  lời:`<br>`{=html}`<br>`{=html}`<br>`{=html}
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

# 9. Khai báo sử dụng AI

Liệt kê mọi lần sử dụng công cụ AI (ChatGPT, Claude, Gemini, Copilot...)
có ảnh hưởng tới mã nguồn hoặc báo cáo. Nếu không sử dụng, ghi "Không sử
dụng".

  ----------------------------------------------------------------------------
  \#         Công cụ    Mục đích   Nội dung   AI trả lời Bạn đã     File /
                                   hỏi (tóm   / gợi ý gì kiểm       commit
                                   tắt)                  chứng,     liên quan
                                                         chỉnh sửa  
                                                         gì         
  ---------- ---------- ---------- ---------- ---------- ---------- ----------
  1          \[...\]    \[Sửa lỗi  \[...\]    \[...\]    \[...\]    \[...\]
                        / Giải                                      
                        thích khái                                  
                        niệm / Cú                                   
                        pháp /                                      
                        ...\]                                       

  2          \[...\]    \[...\]    \[...\]    \[...\]    \[...\]    \[...\]

  3          \[...\]    \[...\]    \[...\]    \[...\]    \[...\]    \[...\]
  ----------------------------------------------------------------------------

  -----------------------------------------------------------------------
  Có lần nào AI gợi ý sai hoặc không phù hợp với đề bài không? Bạn phát
  hiện ra bằng cách nào?`<br>`{=html}Trả
  lời:`<br>`{=html}`<br>`{=html}`<br>`{=html}
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

# 10. Tự đánh giá và bài học

## 10.1. Tự chấm theo thang điểm của đề

  -----------------------------------------------------------------------
  Tiêu chí          Điểm tối đa       Tự chấm           Căn cứ (dẫn tới
                                                        mục/ảnh/test
                                                        trong báo cáo)
  ----------------- ----------------- ----------------- -----------------
  Xác thực          1.0               \[...\]           \[...\]

  Người dùng        2.0               \[...\]           \[...\]

  RBAC Backend      2.0               \[...\]           \[...\]

  Vai trò           1.0               \[...\]           \[...\]

  Chuẩn API         1.0               \[...\]           \[...\]

  Frontend          2.0               \[...\]           \[...\]

  Postman, dữ liệu, 1.0               \[...\]           \[...\]
  vấn đáp                                               

  Cộng điểm (mở     +1.0              \[...\]           \[...\]
  rộng, triển khai                                      
  online)                                               

  Tổng              10 (+1)           \[...\]           
  -----------------------------------------------------------------------

## 10.2. Bài học

  -----------------------------------------------------------------------
  Ba điều bạn hiểu rõ hơn sau bài tập này (về REST, xác thực, phân quyền,
  triển khai...), mỗi điều gắn với một tình huống cụ thể bạn đã gặp khi
  làm bài. Nếu làm lại từ đầu, bạn sẽ làm khác điều gì?`<br>`{=html}Trả
  lời:`<br>`{=html}`<br>`{=html}`<br>`{=html}
  -----------------------------------------------------------------------

  -----------------------------------------------------------------------

# Cam kết

Tôi cam kết báo cáo và mã nguồn nộp kèm là kết quả làm việc của cá nhân
tôi; mọi sự hỗ trợ (từ bạn bè, tài liệu, công cụ AI) đã được khai báo
đầy đủ ở mục 9. Tôi hiểu rằng giảng viên có thể kiểm tra lại bất kỳ nội
dung nào trong báo cáo khi vấn đáp, và việc không giải thích được hoặc
sao chép sẽ bị xử lý theo quy định của học phần.

Hà Nội, ngày \[dd\] tháng \[mm\] năm \[yyyy\]

Sinh viên (ký và ghi rõ họ tên)

\[Họ và tên\]
